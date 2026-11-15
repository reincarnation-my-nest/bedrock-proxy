import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export class EntityEventPacket implements Packet {
    readonly pid = PacketIds.EntityEvent;
    runtimeEntityId = 0n;
    eventId = 0;
    data = 0;
    fireAtPosition: [number, number, number] | null = null;

    read(r: BinaryReader, protocol: number): void {
        this.runtimeEntityId = r.varUInt64();
        this.eventId = r.u8();
        this.data = r.varInt();

        if (protocol > ProtocolVersions.Protocol1_26_10) {
            this.fireAtPosition = r.bool() ? [r.f32le(), r.f32le(), r.f32le()] : null;
        } else {
            this.fireAtPosition = null;
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varUInt64(this.runtimeEntityId);
        w.u8(this.eventId);
        w.varInt(this.data);

        if (protocol > ProtocolVersions.Protocol1_26_10) {
            if (this.fireAtPosition !== null) {
                w.bool(true);
                w.f32le(this.fireAtPosition[0]);
                w.f32le(this.fireAtPosition[1]);
                w.f32le(this.fireAtPosition[2]);
            } else {
                w.bool(false);
            }
        }
    }
}

registerPacket(PacketIds.EntityEvent, EntityEventPacket);
