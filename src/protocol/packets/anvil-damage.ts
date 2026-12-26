import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export class AnvilDamagePacket implements Packet {
    readonly pid = PacketIds.AnvilDamage;
    damage = 0;
    x = 0;
    y = 0;
    z = 0;

    read(r: BinaryReader, protocol: number): void {
        if (protocol !== ProtocolVersions.Protocol1_26_40) {
            this.damage = r.u8();
        } else {
            this.damage = 0;
        }
        this.x = r.varInt();
        this.y = r.varInt();
        this.z = r.varInt();
    }

    write(w: BinaryWriter, protocol: number): void {
        if (protocol !== ProtocolVersions.Protocol1_26_40) {
            w.u8(this.damage);
        }
        w.varInt(this.x);
        w.varInt(this.y);
        w.varInt(this.z);
    }
}

registerPacket(PacketIds.AnvilDamage, AnvilDamagePacket);
