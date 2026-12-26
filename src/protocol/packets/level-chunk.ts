import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { remapChunkPayload } from '../block-mapper.js';

export class LevelChunkPacket implements Packet {
    readonly pid = PacketIds.LevelChunk;
    chunkX = 0;
    chunkZ = 0;
    dimension = 0;
    subChunkCount = 0;
    highestSubChunkCount = 0;
    subChunkLimit: number | null = null;
    cacheEnabled = false;
    blobHashes: bigint[] = [];
    payload: Buffer = Buffer.alloc(0);
    clientBiomeUpdate = false;

    read(r: BinaryReader, protocol: number): void {
        this.chunkX = r.varInt();
        this.chunkZ = r.varInt();
        this.dimension = r.varInt();
        this.subChunkCount = r.varUInt();

        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            this.subChunkLimit = r.bool() ? r.varInt() : null;
            this.cacheEnabled = r.bool();

            const count = r.varUInt();
            this.blobHashes = [];
            for (let i = 0; i < count; i++) {
                this.blobHashes.push(r.u64le());
            }
        } else {
            if (this.subChunkCount === 0xfffffffe) {
                this.highestSubChunkCount = r.u16le();
            }

            this.cacheEnabled = r.bool();
            this.blobHashes = [];
            if (this.cacheEnabled) {
                const count = r.varUInt();
                for (let i = 0; i < count; i++) {
                    this.blobHashes.push(r.u64le());
                }
            }
        }

        const len = r.varUInt();
        this.payload = len > 0 ? r.bytes(len) : Buffer.alloc(0);
        this.clientBiomeUpdate = protocol >= ProtocolVersions.Protocol1_26_60 ? r.bool() : false;
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt(this.chunkX);
        w.varInt(this.chunkZ);
        w.varInt(this.dimension);

        let outSubChunkCount = this.subChunkCount;
        if (protocol < ProtocolVersions.Protocol1_26_40 && this.subChunkLimit !== null) {
            if (this.subChunkLimit < 0) {
                outSubChunkCount = 0xffffffff; // SubChunkRequestModeLimitless
            } else {
                outSubChunkCount = 0xfffffffe; // SubChunkRequestModeLimited
            }
        }

        w.varUInt(outSubChunkCount);

        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            if (this.subChunkLimit !== null) {
                w.bool(true);
                w.varInt(this.subChunkLimit);
            } else {
                w.bool(false);
            }

            w.bool(this.cacheEnabled);
            w.varUInt(this.blobHashes.length);
            for (const h of this.blobHashes) {
                w.u64le(h);
            }
        } else {
            if (outSubChunkCount === 0xfffffffe) {
                const highest = this.subChunkLimit !== null && this.subChunkLimit >= 0
                    ? this.subChunkLimit
                    : this.highestSubChunkCount;
                w.u16le(highest);
            }

            w.bool(this.cacheEnabled);
            if (this.cacheEnabled) {
                w.varUInt(this.blobHashes.length);
                for (const h of this.blobHashes) {
                    w.u64le(h);
                }
            }
        }

        let outPayload = this.payload;
        if (
            !this.cacheEnabled &&
            protocol < ProtocolVersions.Latest &&
            outSubChunkCount > 0 &&
            outSubChunkCount < 0xfffffffe &&
            outPayload.length > 0
        ) {
            outPayload = remapChunkPayload(outPayload, outSubChunkCount, protocol);
        }

        w.varUInt(outPayload.length);
        if (outPayload.length > 0) {
            w.bytes(outPayload);
        }

        if (protocol >= ProtocolVersions.Protocol1_26_60) {
            w.bool(this.clientBiomeUpdate);
        }
    }
}

registerPacket(PacketIds.LevelChunk, LevelChunkPacket);
