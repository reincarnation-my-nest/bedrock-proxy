import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export class AnimatePacket implements Packet {
    readonly pid = PacketIds.Animate;
    action = 0;
    runtimeEntityId = 0n;
    data = 0;
    swingSource: string | null = null;
    handSlot = 0;

    read(r: BinaryReader, protocol: number): void {
        this.action = r.u8();
        this.runtimeEntityId = r.varUInt64();
        this.data = r.f32le();
        this.swingSource = r.bool() ? r.string() : null;
        this.handSlot = protocol >= ProtocolVersions.Protocol1_26_60 ? r.u8() : 0;
    }

    write(w: BinaryWriter, protocol: number): void {
        w.u8(this.action);
        w.varUInt64(this.runtimeEntityId);
        w.f32le(this.data);

        if (this.swingSource !== null) {
            w.bool(true);
            w.string(this.swingSource);
        } else {
            w.bool(false);
        }

        if (protocol >= ProtocolVersions.Protocol1_26_60) {
            w.u8(this.handSlot);
        }
    }
}

registerPacket(PacketIds.Animate, AnimatePacket);
