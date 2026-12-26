import fs from 'node:fs';
import { BinaryReader, BinaryWriter } from './binary.js';
import { ProtocolVersions } from './versions.js';

function tryLoadIdMap(filePath: string): Uint32Array | null {
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    return new Uint32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

function tryLoadHashMap(filePath: string): Map<number, number> | null {
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    const arr = new Uint32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    const map = new Map<number, number>();
    for (let i = 0; i < arr.length; i += 2) {
        map.set(arr[i], arr[i + 1]);
    }
    return map;
}

const BLOCK_MAPS = new Map<number, Uint32Array>();
for (const [proto, file] of [
    [ProtocolVersions.Protocol1_26_50, 'data/block_map_2225_to_2193.bin'],
    [ProtocolVersions.Protocol1_26_40, 'data/block_map_2225_to_2168.bin'],
    [ProtocolVersions.Protocol1_26_30, 'data/block_map_2225_to_1001.bin'],
    [ProtocolVersions.Protocol1_26_20, 'data/block_map_2225_to_975.bin'],
    [ProtocolVersions.Protocol1_26_10, 'data/block_map_2225_to_944.bin'],
    [ProtocolVersions.Protocol1_26_0, 'data/block_map_2225_to_924.bin'],
] as const) {
    const m = tryLoadIdMap(file);
    if (m) BLOCK_MAPS.set(proto, m);
}

const BLOCK_HASH_MAPS = new Map<number, Map<number, number>>();
for (const [proto, file] of [
    [ProtocolVersions.Protocol1_26_50, 'data/block_hash_map_2225_to_2193.bin'],
    [ProtocolVersions.Protocol1_26_40, 'data/block_hash_map_2225_to_2168.bin'],
    [ProtocolVersions.Protocol1_26_30, 'data/block_hash_map_2225_to_1001.bin'],
    [ProtocolVersions.Protocol1_26_20, 'data/block_hash_map_2225_to_975.bin'],
    [ProtocolVersions.Protocol1_26_10, 'data/block_hash_map_2225_to_944.bin'],
    [ProtocolVersions.Protocol1_26_0, 'data/block_hash_map_2225_to_924.bin'],
] as const) {
    const m = tryLoadHashMap(file);
    if (m) BLOCK_HASH_MAPS.set(proto, m);
}

const REVERSE_BLOCK_MAPS = new Map<number, Map<number, number>>();
for (const [proto, table] of BLOCK_MAPS.entries()) {
    const rev = new Map<number, number>();
    for (let id1001 = 0; id1001 < table.length; id1001++) {
        const idOld = table[id1001];
        if (!rev.has(idOld)) rev.set(idOld, id1001);
    }
    REVERSE_BLOCK_MAPS.set(proto, rev);
}

const REVERSE_HASH_MAPS = new Map<number, Map<number, number>>();
for (const [proto, hmap] of BLOCK_HASH_MAPS.entries()) {
    const rev = new Map<number, number>();
    for (const [h1001, hOld] of hmap.entries()) {
        if (!rev.has(hOld)) rev.set(hOld, h1001);
    }
    REVERSE_HASH_MAPS.set(proto, rev);
}

export function mapBlockId(id1001: number, targetProtocol: number): number {
    const hmap = BLOCK_HASH_MAPS.get(targetProtocol);
    if (hmap) {
        const mappedHash = hmap.get(id1001 >>> 0);
        if (mappedHash !== undefined) return mappedHash | 0;
    }

    const table = BLOCK_MAPS.get(targetProtocol);
    if (!table) return id1001;
    return id1001 >= 0 && id1001 < table.length ? table[id1001] : id1001;
}

export function mapBlockIdToLatest(idOld: number, sourceProtocol: number): number {
    const rhash = REVERSE_HASH_MAPS.get(sourceProtocol);
    if (rhash) {
        const mappedHash = rhash.get(idOld >>> 0);
        if (mappedHash !== undefined) return mappedHash | 0;
    }

    const rev = REVERSE_BLOCK_MAPS.get(sourceProtocol);
    if (!rev) return idOld;
    return rev.get(idOld) ?? idOld;
}

export function remapChunkPayload(
    payload: Buffer,
    subChunkCount: number,
    targetProtocol: number,
): Buffer {
    if (!BLOCK_MAPS.has(targetProtocol) && !BLOCK_HASH_MAPS.has(targetProtocol)) {
        return payload;
    }

    const r = new BinaryReader(payload);
    const w = new BinaryWriter(payload.length);

    for (let s = 0; s < subChunkCount; s++) {
        if (r.eof) break;
        const version = r.u8();
        w.u8(version);

        if (version !== 8 && version !== 9) {
            w.bytes(r.bytes(r.remaining));
            return w.toBuffer();
        }

        const storageCount = r.u8();
        w.u8(storageCount);

        if (version === 9) {
            w.i8(r.i8());
        }

        for (let layer = 0; layer < storageCount; layer++) {
            const header = r.u8();
            w.u8(header);

            const isRuntime = (header & 1) !== 0;
            const bitsPerBlock = header >> 1;

            if (bitsPerBlock === 0) {
                const id = r.varInt();
                w.varInt(isRuntime ? mapBlockId(id, targetProtocol) : id);
                continue;
            }

            const blocksPerWord = Math.floor(32 / bitsPerBlock);
            const wordCount = Math.ceil(4096 / blocksPerWord);
            w.bytes(r.bytes(wordCount * 4));

            const paletteLen = r.varInt();
            w.varInt(paletteLen);
            for (let p = 0; p < paletteLen; p++) {
                const id = r.varInt();
                w.varInt(isRuntime ? mapBlockId(id, targetProtocol) : id);
            }
        }
    }

    if (!r.eof) {
        w.bytes(r.bytes(r.remaining));
    }

    return w.toBuffer();
}
