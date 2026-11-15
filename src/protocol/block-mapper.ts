import fs from 'node:fs';
import { BinaryReader, BinaryWriter } from './binary.js';
import { ProtocolVersions } from './versions.js';

function loadMap(filePath: string): Uint32Array {
    const buf = fs.readFileSync(filePath);
    return new Uint32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

const BLOCK_MAPS = new Map<number, Uint32Array>([
    [ProtocolVersions.Protocol1_26_10, loadMap('data/block_map_975_to_944.bin')],
    [ProtocolVersions.Protocol1_26_0, loadMap('data/block_map_975_to_924.bin')],
]);

const REVERSE_BLOCK_MAPS = new Map<number, Map<number, number>>();

for (const [proto, table] of BLOCK_MAPS.entries()) {
    const rev = new Map<number, number>();
    for (let id975 = 0; id975 < table.length; id975++) {
        const idOld = table[id975];
        if (!rev.has(idOld)) {
            rev.set(idOld, id975);
        }
    }
    REVERSE_BLOCK_MAPS.set(proto, rev);
}

export function mapBlockId(id975: number, targetProtocol: number): number {
    const table = BLOCK_MAPS.get(targetProtocol);
    if (!table) return id975;
    return id975 >= 0 && id975 < table.length ? table[id975] : id975;
}

export function mapBlockIdToLatest(idOld: number, sourceProtocol: number): number {
    const rev = REVERSE_BLOCK_MAPS.get(sourceProtocol);
    if (!rev) return idOld;
    return rev.get(idOld) ?? idOld;
}

export function remapChunkPayload(
    payload: Buffer,
    subChunkCount: number,
    targetProtocol: number,
): Buffer {
    if (!BLOCK_MAPS.has(targetProtocol)) {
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
