import fs from 'node:fs';
import { BinaryReader, BinaryWriter } from './binary.js';

const mapBuf = fs.readFileSync('data/block_map_975_to_944.bin');
export const BLOCK_MAP_975_TO_944 = new Uint32Array(
    mapBuf.buffer,
    mapBuf.byteOffset,
    mapBuf.byteLength / 4,
);

let loggedSample = false;

export function mapBlockId(id975: number): number {
    if (!loggedSample) {
        //console.log('[block-mapper] sample raw id975:', id975, '-> mapped:', BLOCK_MAP_975_TO_944[id975]);
    }
    return id975 >= 0 && id975 < BLOCK_MAP_975_TO_944.length
        ? BLOCK_MAP_975_TO_944[id975]
        : 0;
}

export function remapChunkPayload(payload: Buffer, subChunkCount: number): Buffer {
    const r = new BinaryReader(payload);
    const w = new BinaryWriter(payload.length);

    for (let s = 0; s < subChunkCount; s++) {
        if (r.eof) break;
        const version = r.u8();
        w.u8(version);

        if (version !== 8 && version !== 9) {
            //console.log('[block-mapper] unknown subchunk version:', version);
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
                if (!loggedSample) {
                    //console.log('[block-mapper] bits=0, isRuntime:', isRuntime, 'raw id:', id);
                }
                w.varInt(isRuntime ? mapBlockId(id) : id);
                continue;
            }

            const blocksPerWord = Math.floor(32 / bitsPerBlock);
            const wordCount = Math.ceil(4096 / blocksPerWord);
            w.bytes(r.bytes(wordCount * 4));

            const paletteLen = r.varInt();
            w.varInt(paletteLen);
            for (let p = 0; p < paletteLen; p++) {
                const id = r.varInt();
                if (!loggedSample) {
                    //console.log('[block-mapper] bits=' + bitsPerBlock, 'isRuntime:', isRuntime, 'raw id:', id);
                }
                w.varInt(isRuntime ? mapBlockId(id) : id);
            }
            loggedSample = true;
        }
    }

    if (!r.eof) {
        w.bytes(r.bytes(r.remaining));
    }

    return w.toBuffer();
}
