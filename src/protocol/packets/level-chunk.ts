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
    cacheEnabled = false;
    blobHashes: bigint[] = [];
    payload: Buffer = Buffer.alloc(0);

    read(r: BinaryReader, _protocol: number): void {
        this.chunkX = r.varInt();
        this.chunkZ = r.varInt();
        this.dimension = r.varInt();
        this.subChunkCount = r.varUInt();

        if (this.subChunkCount === 0xfffffffe) {
            this.highestSubChunkCount = r.u16le();
        }

        this.cacheEnabled = r.bool();
        if (this.cacheEnabled) {
            const count = r.varUInt();
            this.blobHashes = [];
            for (let i = 0; i < count; i++) {
                this.blobHashes.push(r.u64le());
            }
        }

        const len = r.varUInt();
        this.payload = len > 0 ? r.bytes(len) : Buffer.alloc(0);

        console.log('[LC-DEBUG]', {
            subChunkCount: this.subChunkCount.toString(16),
            highestSubChunk: this.highestSubChunkCount,
            cache: this.cacheEnabled,
            len: this.payload.length,
            headHex: this.payload.subarray(0, 24).toString('hex'),
        });

    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt(this.chunkX);
        w.varInt(this.chunkZ);
        w.varInt(this.dimension);
        w.varUInt(this.subChunkCount);

        if (this.subChunkCount === 0xfffffffe) {
            w.u16le(this.highestSubChunkCount);
        }

        w.bool(this.cacheEnabled);
        if (this.cacheEnabled) {
            w.varUInt(this.blobHashes.length);
            for (const h of this.blobHashes) {
                w.u64le(h);
            }
        }

        let outPayload = this.payload;
        if (
            !this.cacheEnabled &&
            protocol < ProtocolVersions.Latest &&
            this.subChunkCount > 0 &&
            this.subChunkCount < 0xfffffffe &&
            outPayload.length > 0
        ) {
            outPayload = remapChunkPayload(outPayload, this.subChunkCount, protocol);
        }

        w.varUInt(outPayload.length);
        if (outPayload.length > 0) {
            w.bytes(outPayload);
        }
        /*console.log(
            '[LevelChunk] subChunkCount:',
            this.subChunkCount,
            'cache:',
            this.cacheEnabled,
            'payloadLen:',
            this.payload.length,
        );*/
    }
}

registerPacket(PacketIds.LevelChunk, LevelChunkPacket);
