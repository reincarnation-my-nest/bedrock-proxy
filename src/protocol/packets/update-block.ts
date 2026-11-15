import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { mapBlockId } from '../block-mapper.js';

export class UpdateBlockPacket implements Packet {
    readonly pid = PacketIds.UpdateBlock;
    x = 0;
    y = 0;
    z = 0;
    blockRuntimeId = 0;
    flags = 0;
    layer = 0;

    read(r: BinaryReader, _protocol: number): void {
        this.x = r.varInt();
        this.y = r.varUInt();
        this.z = r.varInt();
        this.blockRuntimeId = r.varUInt();
        this.flags = r.varUInt();
        this.layer = r.varUInt();
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt(this.x);
        w.varUInt(this.y);
        w.varInt(this.z);
        const outId = protocol <= ProtocolVersions.Protocol1_26_10
            ? mapBlockId(this.blockRuntimeId, protocol)
            : this.blockRuntimeId;
        w.varUInt(outId);
        w.varUInt(this.flags);
        w.varUInt(this.layer);
    }
}

registerPacket(PacketIds.UpdateBlock, UpdateBlockPacket);
