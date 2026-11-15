import fs from 'node:fs';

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

    readTag(tagId: number): unknown {
        switch (tagId) {
            case 1: return this.u8();
            case 2: return this.i16le();
            case 3: return this.varInt();
            case 4: return this.varInt64().toString();
            case 5: return this.f32le();
            case 6: return this.f64le();
            case 7: { const len = this.varInt(); this.offset += len; return `<bytes:${len}>`; }
            case 8: return this.string();
            case 9: {
                const elemId = this.u8();
                const len = this.varInt();
                const arr = [];
                for (let i = 0; i < len; i++) arr.push(this.readTag(elemId));
                return arr;
            }
            case 10: {
                const obj: Record<string, unknown> = {};
                while (true) {
                    const id = this.u8();
                    if (id === 0) break;
                    const name = this.string();
                    obj[name] = this.readTag(id);
                }
                return obj;
            }
            case 11: { const len = this.varInt(); for (let i = 0; i < len; i++) this.varInt(); return `<ints:${len}>`; }
            case 12: { const len = this.varInt(); for (let i = 0; i < len; i++) this.varInt64(); return `<longs:${len}>`; }
            default: throw new Error(`Unknown NBT tag ${tagId} at ${this.offset}`);
        }
    }
}

interface BlockStateEntry {
    name: string;
    states?: Record<string, unknown>;
}

function loadCanonicalBlocks(filePath: string): BlockStateEntry[] {
    const r = new NbtReader(fs.readFileSync(filePath));
    const list: BlockStateEntry[] = [];
    while (r.offset < r.buf.length) {
        const rootId = r.u8();
        if (rootId !== 10) break;
        r.string(); // root name
        list.push(r.readTag(10) as unknown as BlockStateEntry);
    }
    return list;
}

function stateKey(b: BlockStateEntry): string {
    const states = b.states ?? {};
    const sorted = Object.keys(states).sort().map((k) => `${k}=${JSON.stringify(states[k])}`).join(',');
    return `${b.name}|${sorted}`;
}

const blocks975 = loadCanonicalBlocks('data/blocks_975.nbt');
const blocks944 = loadCanonicalBlocks('data/blocks_924.nbt');

const map944 = new Map<string, number>();
let stoneId944 = 0;
let airId944 = 0;

blocks944.forEach((b, id) => {
    map944.set(stateKey(b), id);
    if (b.name === 'minecraft:stone') stoneId944 = id;
    if (b.name === 'minecraft:air') airId944 = id;
});

const table = new Uint32Array(blocks975.length);
let mapped = 0;

blocks975.forEach((b, id975) => {
    const exact = map944.get(stateKey(b));
    if (exact !== undefined) {
        table[id975] = exact;
        mapped++;
    } else {
        table[id975] = b.name.includes('air') ? airId944 : stoneId944;
    }
});

fs.writeFileSync('data/block_map_975_to_944.bin', Buffer.from(table.buffer));
console.log(`Done! 975 count: ${blocks975.length}, 944 count: ${blocks944.length}, exact mapped: ${mapped}`);
