import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { remapChunkPayload } from '../block-mapper.js';

const HEIGHT_MAP_HAS_DATA = 1;
const SUB_CHUNK_RESULT_SUCCESS_ALL_AIR = 6;

export interface SubChunkEntry {
    offset: [number, number, number];
    result: number;
    rawPayload: Buffer;
    heightMapType: number;
    heightMapData: Buffer;
    renderHeightMapType: number;
    renderHeightMapData: Buffer;
    blobHash: bigint;
}

export class SubChunkPacket implements Packet {
    readonly pid = PacketIds.SubChunk;

    cacheEnabled = false;
    dimension = 0;
    position: [number, number, number] = [0, 0, 0];
    entries: SubChunkEntry[] = [];

    read(r: BinaryReader, _protocol: number): void {
        this.cacheEnabled = r.bool();
        this.dimension = r.varInt();
        this.position = [r.varInt(), r.varInt(), r.varInt()];

        const count = r.u32le();
        this.entries = [];

        for (let i = 0; i < count; i++) {
            const offset: [number, number, number] = [r.i8(), r.i8(), r.i8()];
            const result = r.u8();

            let rawPayload = Buffer.alloc(0);
            if (!this.cacheEnabled || result !== SUB_CHUNK_RESULT_SUCCESS_ALL_AIR) {
                const len = r.varUInt();
                rawPayload = len > 0 ? r.bytes(len) : Buffer.alloc(0);
            }

            const heightMapType = r.u8();
            const heightMapData = heightMapType === HEIGHT_MAP_HAS_DATA
                ? r.bytes(256)
                : Buffer.alloc(0);

            const renderHeightMapType = r.u8();
            const renderHeightMapData = renderHeightMapType === HEIGHT_MAP_HAS_DATA
                ? r.bytes(256)
                : Buffer.alloc(0);

            const blobHash = this.cacheEnabled ? r.u64le() : 0n;

            this.entries.push({
                offset,
                result,
                rawPayload,
                heightMapType,
                heightMapData,
                renderHeightMapType,
                renderHeightMapData,
                blobHash,
            });
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.bool(this.cacheEnabled);
        w.varInt(this.dimension);
        w.varInt(this.position[0]);
        w.varInt(this.position[1]);
        w.varInt(this.position[2]);

        w.u32le(this.entries.length);

        for (const entry of this.entries) {
            w.i8(entry.offset[0]);
            w.i8(entry.offset[1]);
            w.i8(entry.offset[2]);
            w.u8(entry.result);

            if (!this.cacheEnabled || entry.result !== SUB_CHUNK_RESULT_SUCCESS_ALL_AIR) {
                let outPayload = entry.rawPayload;
                if (protocol < ProtocolVersions.Latest && outPayload.length > 0) {
                    outPayload = remapChunkPayload(outPayload, 1, protocol);
                }
                w.varUInt(outPayload.length);
                if (outPayload.length > 0) {
                    w.bytes(outPayload);
                }
            }

            w.u8(entry.heightMapType);
            if (entry.heightMapType === HEIGHT_MAP_HAS_DATA) {
                w.bytes(entry.heightMapData);
            }

            w.u8(entry.renderHeightMapType);
            if (entry.renderHeightMapType === HEIGHT_MAP_HAS_DATA) {
                w.bytes(entry.renderHeightMapData);
            }

            if (this.cacheEnabled) {
                w.u64le(entry.blobHash);
            }
        }
    }
}

registerPacket(PacketIds.SubChunk, SubChunkPacket);
