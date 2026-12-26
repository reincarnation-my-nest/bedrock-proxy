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
    rawPayload: Buffer | null;
    heightMapType: number;
    heightMapData: Buffer | null;
    renderHeightMapType: number;
    renderHeightMapData: Buffer | null;
    blobHash: bigint | null;
}

function readHeightMap(r: BinaryReader, isV2193: boolean): Buffer {
    if (!isV2193) return r.bytes(256);
    const parts: Buffer[] = [];
    for (let offset = 0; offset !== 256; offset += 16) {
        const len = r.varUInt();
        parts.push(r.bytes(len));
    }
    return Buffer.concat(parts);
}

function writeHeightMap(w: BinaryWriter, data: Buffer, isV2193: boolean): void {
    if (!isV2193) {
        w.bytes(data);
        return;
    }
    for (let offset = 0; offset !== 256; offset += 16) {
        w.varUInt(16);
        w.bytes(data.subarray(offset, offset + 16));
    }
}

export class SubChunkPacket implements Packet {
    readonly pid = PacketIds.SubChunk;

    cacheEnabled = false;
    dimension = 0;
    position: [number, number, number] = [0, 0, 0];
    entries: SubChunkEntry[] = [];

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;

        this.cacheEnabled = r.bool();
        this.dimension = r.varInt();
        this.position = isV2168
            ? [r.i32le(), r.i32le(), r.i32le()]
            : [r.varInt(), r.varInt(), r.varInt()];

        const count = isV2168 ? r.varUInt() : r.u32le();
        this.entries = [];

        for (let i = 0; i !== count; i++) {
            const offset: [number, number, number] = [r.i8(), r.i8(), r.i8()];
            const result = r.u8();

            let rawPayload: Buffer | null = null;
            if (isV2168) {
                if (r.bool()) {
                    const len = r.varUInt();
                    rawPayload = len > 0 ? r.bytes(len) : Buffer.alloc(0);
                }
            } else if (!this.cacheEnabled || result !== SUB_CHUNK_RESULT_SUCCESS_ALL_AIR) {
                const len = r.varUInt();
                rawPayload = len > 0 ? r.bytes(len) : Buffer.alloc(0);
            }

            const heightMapType = r.u8();
            let heightMapData: Buffer | null = null;
            if (isV2168) {
                if (r.bool()) heightMapData = readHeightMap(r, isV2193);
            } else if (heightMapType === HEIGHT_MAP_HAS_DATA) {
                heightMapData = readHeightMap(r, isV2193);
            }

            const renderHeightMapType = r.u8();
            let renderHeightMapData: Buffer | null = null;
            if (isV2168) {
                if (r.bool()) renderHeightMapData = readHeightMap(r, isV2193);
            } else if (renderHeightMapType === HEIGHT_MAP_HAS_DATA) {
                renderHeightMapData = readHeightMap(r, isV2193);
            }

            let blobHash: bigint | null = null;
            if (isV2168) {
                if (r.bool()) blobHash = r.u64le();
            } else if (this.cacheEnabled) {
                blobHash = r.u64le();
            }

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
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;

        w.bool(this.cacheEnabled);
        w.varInt(this.dimension);
        if (isV2168) {
            w.i32le(this.position[0]);
            w.i32le(this.position[1]);
            w.i32le(this.position[2]);
        } else {
            w.varInt(this.position[0]);
            w.varInt(this.position[1]);
            w.varInt(this.position[2]);
        }

        if (isV2168) w.varUInt(this.entries.length);
        else w.u32le(this.entries.length);

        for (const entry of this.entries) {
            w.i8(entry.offset[0]);
            w.i8(entry.offset[1]);
            w.i8(entry.offset[2]);
            w.u8(entry.result);

            let outPayload = entry.rawPayload ?? Buffer.alloc(0);
            if (protocol < ProtocolVersions.Latest && outPayload.length > 0) {
                outPayload = remapChunkPayload(outPayload, 1, protocol);
            }

            if (isV2168) {
                if (entry.rawPayload !== null) {
                    w.bool(true);
                    w.varUInt(outPayload.length);
                    if (outPayload.length > 0) w.bytes(outPayload);
                } else {
                    w.bool(false);
                }
            } else if (!this.cacheEnabled || entry.result !== SUB_CHUNK_RESULT_SUCCESS_ALL_AIR) {
                w.varUInt(outPayload.length);
                if (outPayload.length > 0) w.bytes(outPayload);
            }

            w.u8(entry.heightMapType);
            if (isV2168) {
                if (entry.heightMapData !== null) {
                    w.bool(true);
                    writeHeightMap(w, entry.heightMapData, isV2193);
                } else {
                    w.bool(false);
                }
            } else if (entry.heightMapType === HEIGHT_MAP_HAS_DATA) {
                writeHeightMap(w, entry.heightMapData ?? Buffer.alloc(256), isV2193);
            }

            w.u8(entry.renderHeightMapType);
            if (isV2168) {
                if (entry.renderHeightMapData !== null) {
                    w.bool(true);
                    writeHeightMap(w, entry.renderHeightMapData, isV2193);
                } else {
                    w.bool(false);
                }
            } else if (entry.renderHeightMapType === HEIGHT_MAP_HAS_DATA) {
                writeHeightMap(w, entry.renderHeightMapData ?? Buffer.alloc(256), isV2193);
            }

            if (isV2168) {
                if (entry.blobHash !== null) {
                    w.bool(true);
                    w.u64le(entry.blobHash);
                } else {
                    w.bool(false);
                }
            } else if (this.cacheEnabled) {
                w.u64le(entry.blobHash ?? 0n);
            }
        }
    }
}

registerPacket(PacketIds.SubChunk, SubChunkPacket);
