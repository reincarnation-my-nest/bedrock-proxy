import type { BinaryReader } from '../binary.js';

export function readRawCompoundTag(r: BinaryReader): Buffer {
    const start = r.offset;
    skipCompoundTag(r);
    return r.data.subarray(start, r.offset);
}

export function skipCompoundTag(r: BinaryReader): void {
    const rootId = r.u8();
    if (rootId === 0) return;
    r.string();
    skipTagPayload(r, rootId);
}

function skipTagPayload(r: BinaryReader, tagId: number): void {
    switch (tagId) {
        case 1: r.skip(1); break;
        case 2: r.skip(2); break;
        case 3: r.varInt(); break;
        case 4: r.varInt64(); break;
        case 5: r.skip(4); break;
        case 6: r.skip(8); break;
        case 7: { const len = r.varInt(); r.skip(len); break; }
        case 8: r.string(); break;
        case 9: {
            const elemId = r.u8();
            const len = r.varInt();
            for (let i = 0; i < len; i++) skipTagPayload(r, elemId);
            break;
        }
        case 10: {
            while (true) {
                const id = r.u8();
                if (id === 0) break;
                r.string();
                skipTagPayload(r, id);
            }
            break;
        }
        case 11: { const len = r.varInt(); for (let i = 0; i < len; i++) r.varInt(); break; }
        case 12: { const len = r.varInt(); for (let i = 0; i < len; i++) r.varInt64(); break; }
        default:
            throw new Error(`Unknown NBT tag id: ${tagId}`);
    }
}
