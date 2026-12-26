import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export class SubChunkRequestPacket implements Packet {
    readonly pid = PacketIds.SubChunkRequest;
    dimension = 0;
    subChunkPos: [number, number, number] = [0, 0, 0]
    offsets: [number, number, number][] = [];

    read(r: BinaryReader, protocol: number): void {
        this.dimension = r.varInt();

        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            const count = r.varUInt();
            this.offsets = [];
            for (let i = 0; i < count; i++) {
                this.offsets.push([r.i8(), r.i8(), r.i8()]);
            }
            this.subChunkPos = [r.i32le(), r.i32le(), r.i32le()];
        } else {
            this.subChunkPos = [r.varInt(), r.varInt(), r.varInt()];
            const count = r.u32le();
            this.offsets = [];
            for (let i = 0; i < count; i++) {
                this.offsets.push([r.i8(), r.i8(), r.i8()]);
            }
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt(this.dimension);

        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            w.varUInt(this.offsets.length);
            for (const [dx, dy, dz] of this.offsets) {
                w.i8(dx);
                w.i8(dy);
                w.i8(dz);
            }
            w.i32le(this.subChunkPos[0]);
            w.i32le(this.subChunkPos[1]);
            w.i32le(this.subChunkPos[2]);
        } else {
            w.varInt(this.subChunkPos[0]);
            w.varInt(this.subChunkPos[1]);
            w.varInt(this.subChunkPos[2]);
            w.u32le(this.offsets.length);
            for (const [dx, dy, dz] of this.offsets) {
                w.i8(dx);
                w.i8(dy);
                w.i8(dz);
            }
        }
    }
}

registerPacket(PacketIds.SubChunkRequest, SubChunkRequestPacket);
