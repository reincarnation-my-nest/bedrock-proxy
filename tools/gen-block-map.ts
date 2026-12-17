import fs from 'node:fs';
import path from 'node:path';

type NbtVal =
    | { type: 1; val: number }
    | { type: 2; val: number }
    | { type: 3; val: number }
    | { type: 4; val: bigint }
    | { type: 5; val: number }
    | { type: 6; val: number }
    | { type: 7; val: Buffer }
    | { type: 8; val: string }
    | { type: 9; elemType: number; val: NbtVal[] }
    | { type: 10; val: Map<string, NbtVal> }
    | { type: 11; val: number[] }
    | { type: 12; val: bigint[] };

class NbtReader {
    offset = 0;
    constructor(public buf: Buffer) {}

    u8(): number { return this.buf[this.offset++]; }
    i16le(): number { const v = this.buf.readInt16LE(this.offset); this.offset += 2; return v; }
    i32le(): number { const v = this.buf.readInt32LE(this.offset); this.offset += 4; return v; }
    i64le(): bigint { const v = this.buf.readBigInt64LE(this.offset); this.offset += 8; return v; }
    f32le(): number { const v = this.buf.readFloatLE(this.offset); this.offset += 4; return v; }
    f64le(): number { const v = this.buf.readDoubleLE(this.offset); this.offset += 8; return v; }

    varUInt(): number {
        let res = 0, shift = 0;
        while (true) {
            const b = this.u8();
            res |= (b & 0x7f) << shift;
            if ((b & 0x80) === 0) return res >>> 0;
            shift += 7;
        }
    }

    varInt(): number {
        const v = this.varUInt();
        return (v >>> 1) ^ -(v & 1);
    }

    varUInt64(): bigint {
        let res = 0n, shift = 0n;
        while (true) {
            const b = this.u8();
            res |= BigInt(b & 0x7f) << shift;
            if ((b & 0x80) === 0) return res;
            shift += 7n;
        }
    }

    varInt64(): bigint {
        const v = this.varUInt64();
        return (v >> 1n) ^ -(v & 1n);
    }

    string(): string {
        const len = this.varUInt();
        const s = this.buf.toString('utf8', this.offset, this.offset + len);
        this.offset += len;
        return s;
    }

    readTag(tagId: number): NbtVal {
        switch (tagId) {
            case 1: return { type: 1, val: this.u8() };
            case 2: return { type: 2, val: this.i16le() };
            case 3: return { type: 3, val: this.varInt() };
            case 4: return { type: 4, val: this.varInt64() };
            case 5: return { type: 5, val: this.f32le() };
            case 6: return { type: 6, val: this.f64le() };
            case 7: { const len = this.varInt(); const b = this.buf.subarray(this.offset, this.offset + len); this.offset += len; return { type: 7, val: b }; }
            case 8: return { type: 8, val: this.string() };
            case 9: {
                const elemType = this.u8();
                const len = this.varInt();
                const arr: NbtVal[] = [];
                for (let i = 0; i < len; i++) arr.push(this.readTag(elemType));
                return { type: 9, elemType, val: arr };
            }
            case 10: {
                const map = new Map<string, NbtVal>();
                while (true) {
                    const id = this.u8();
                    if (id === 0) break;
                    const name = this.string();
                    map.set(name, this.readTag(id));
                }
                return { type: 10, val: map };
            }
            case 11: { const len = this.varInt(); const arr: number[] = []; for (let i = 0; i < len; i++) arr.push(this.varInt()); return { type: 11, val: arr }; }
            case 12: { const len = this.varInt(); const arr: bigint[] = []; for (let i = 0; i < len; i++) arr.push(this.varInt64()); return { type: 12, val: arr }; }
            default: throw new Error(`Unknown NBT tag ${tagId} at ${this.offset}`);
        }
    }
}

class NetworkNbtWriter {
    private chunks: Buffer[] = [];
    u8(v: number) { this.chunks.push(Buffer.from([v & 0xff])); }
    i16le(v: number) { const b = Buffer.allocUnsafe(2); b.writeInt16LE(v); this.chunks.push(b); }
    f32le(v: number) { const b = Buffer.allocUnsafe(4); b.writeFloatLE(v); this.chunks.push(b); }
    f64le(v: number) { const b = Buffer.allocUnsafe(8); b.writeDoubleLE(v); this.chunks.push(b); }
    varUInt(v: number) {
        v >>>= 0;
        const out: number[] = [];
        while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v >>>= 7; }
        out.push(v);
        this.chunks.push(Buffer.from(out));
    }
    varInt(v: number) { this.varUInt((v << 1) ^ (v >> 31)); }
    varUInt64(v: bigint) {
        v = BigInt.asUintN(64, v);
        const out: number[] = [];
        while (v >= 0x80n) { out.push(Number(v & 0x7fn) | 0x80); v >>= 7n; }
        out.push(Number(v));
        this.chunks.push(Buffer.from(out));
    }
    varInt64(v: bigint) { this.varUInt64((v << 1n) ^ (v >> 63n)); }
    string(s: string) { const b = Buffer.from(s, 'utf8'); this.varUInt(b.length); this.chunks.push(b); }

    writeTag(tag: NbtVal): void {
        switch (tag.type) {
            case 1: this.u8(tag.val); break;
            case 2: this.i16le(tag.val); break;
            case 3: this.varInt(tag.val); break;
            case 4: this.varInt64(tag.val); break;
            case 5: this.f32le(tag.val); break;
            case 6: this.f64le(tag.val); break;
            case 7: this.varInt(tag.val.length); this.chunks.push(tag.val); break;
            case 8: this.string(tag.val); break;
            case 9: this.u8(tag.elemType); this.varInt(tag.val.length); for (const el of tag.val) this.writeTag(el); break;
            case 10: {
                for (const k of Array.from(tag.val.keys()).sort()) {
                    const child = tag.val.get(k)!;
                    this.u8(child.type);
                    this.string(k);
                    this.writeTag(child);
                }
                this.u8(0);
                break;
            }
            case 11: this.varInt(tag.val.length); for (const v of tag.val) this.varInt(v); break;
            case 12: this.varInt(tag.val.length); for (const v of tag.val) this.varInt64(v); break;
        }
    }

    toBuffer(): Buffer { return Buffer.concat(this.chunks); }
}

function fnv1a32(buf: Buffer): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < buf.length; i++) {
        hash ^= buf[i];
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

interface ParsedBlock {
    name: string;
    key: string;
    hash: number;
}

function loadBlocksWithHashes(filePath: string): ParsedBlock[] {
    const r = new NbtReader(fs.readFileSync(filePath));
    const list: ParsedBlock[] = [];
    while (r.offset < r.buf.length) {
        const rootId = r.u8();
        if (rootId !== 10) break;
        r.string();
        const root = r.readTag(10);
        if (root.type !== 10) continue;

        const nameTag = root.val.get('name');
        const statesTag = root.val.get('states');
        const name = nameTag?.type === 8 ? nameTag.val : '';

        // Собираем канонический Compound (только name + отсортированные states) для FNV-1a хэша
        const canonical = new Map<string, NbtVal>();
        canonical.set('name', { type: 8, val: name });
        canonical.set('states', statesTag?.type === 10 ? statesTag : { type: 10, val: new Map() });

        const w = new NetworkNbtWriter();
        w.u8(10);
        w.string('');
        w.writeTag({ type: 10, val: canonical });
        const hash = fnv1a32(w.toBuffer());

        const stateParts: string[] = [];
        if (statesTag?.type === 10) {
            for (const k of Array.from(statesTag.val.keys()).sort()) {
                const v = statesTag.val.get(k)!;
                stateParts.push(`${k}=${v.type}:${String(v.val)}`);
            }
        }
        list.push({ name, key: `${name}|${stateParts.join(',')}`, hash });
    }
    return list;
}

function buildMaps(fromProto: string, toProto: string, dir = 'data'): void {
    const fromBlocks = loadBlocksWithHashes(path.join(dir, `blocks_${fromProto}.nbt`));
    const toBlocks = loadBlocksWithHashes(path.join(dir, `blocks_${toProto}.nbt`));

    const toByKey = new Map<string, { id: number; hash: number }>();
    let stoneId = 0, stoneHash = 0;
    let airId = 0, airHash = 0;

    toBlocks.forEach((b, id) => {
        toByKey.set(b.key, { id, hash: b.hash });
        if (b.name === 'minecraft:stone') { stoneId = id; stoneHash = b.hash; }
        if (b.name === 'minecraft:air') { airId = id; airHash = b.hash; }
    });

    const idTable = new Uint32Array(fromBlocks.length);
    const hashPairs = new Uint32Array(fromBlocks.length * 2);
    let exact = 0;

    fromBlocks.forEach((b, idFrom) => {
        const match = toByKey.get(b.key);
        const isAir = b.name.includes('air');
        const targetId = match ? match.id : (isAir ? airId : stoneId);
        const targetHash = match ? match.hash : (isAir ? airHash : stoneHash);
        if (match) exact++;

        idTable[idFrom] = targetId;
        hashPairs[idFrom * 2] = b.hash;
        hashPairs[idFrom * 2 + 1] = targetHash;
    });

    fs.writeFileSync(path.join(dir, `block_map_${fromProto}_to_${toProto}.bin`), Buffer.from(idTable.buffer));
    fs.writeFileSync(path.join(dir, `block_hash_map_${fromProto}_to_${toProto}.bin`), Buffer.from(hashPairs.buffer));
    console.log(`[OK] ${fromProto} -> ${toProto}: ${fromBlocks.length} блоков (точных: ${exact})`);
}

for (const target of ['975', '944', '924']) {
    if (fs.existsSync(path.join('data', `blocks_${target}.nbt`))) {
        buildMaps('1001', target, 'data');
    }
}
