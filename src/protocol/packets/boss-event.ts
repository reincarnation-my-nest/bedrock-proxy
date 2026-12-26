import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export class BossEventPacket implements Packet {
    readonly pid = PacketIds.BossEvent;
    bossUniqueEntityId = 0n;
    playerUniqueEntityId = 0n;
    action = 0;
    title = '';
    filteredTitle = '';
    healthPercentage = 0;
    darkenSky = 0;
    color = 0;
    overlay = 0;

    read(r: BinaryReader, protocol: number): void {
        this.bossUniqueEntityId = r.varInt64();

        if (protocol >= ProtocolVersions.Protocol1_26_50) {
            this.playerUniqueEntityId = 0n;
            this.action = r.u8();
            this.title = r.string();
            this.filteredTitle = r.string();
            this.healthPercentage = r.f32le();
            this.color = r.u8();
            this.overlay = r.u8();
            return;
        }

        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            this.playerUniqueEntityId = r.varInt64();
            this.action = r.u8();
            this.title = r.string();
            this.filteredTitle = r.string();
            this.healthPercentage = r.f32le();
            this.color = r.u8();
            this.overlay = r.u8();
            return;
        }

        this.action = r.varUInt();
        switch (this.action) {
            case 0:
                this.title = r.string();
                this.filteredTitle = r.string();
                this.healthPercentage = r.f32le();
                this.darkenSky = r.u16le();
                this.color = r.varUInt();
                this.overlay = r.varUInt();
                break;
            case 1:
            case 3:
            case 8:
                this.playerUniqueEntityId = r.varInt64();
                break;
            case 4:
                this.healthPercentage = r.f32le();
                break;
            case 5:
                this.title = r.string();
                this.filteredTitle = r.string();
                break;
            case 6:
                this.darkenSky = r.u16le();
                this.color = r.varUInt();
                this.overlay = r.varUInt();
                break;
            case 7:
                this.color = r.varUInt();
                this.overlay = r.varUInt();
                break;
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt64(this.bossUniqueEntityId);

        if (protocol >= ProtocolVersions.Protocol1_26_50) {
            w.u8(this.action);
            w.string(this.title);
            w.string(this.filteredTitle);
            w.f32le(this.healthPercentage);
            w.u8(this.color);
            w.u8(this.overlay);
            return;
        }

        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            w.varInt64(this.playerUniqueEntityId);
            w.u8(this.action);
            w.string(this.title);
            w.string(this.filteredTitle);
            w.f32le(this.healthPercentage);
            w.u8(this.color);
            w.u8(this.overlay);
            return;
        }

        w.varUInt(this.action);
        switch (this.action) {
            case 0:
                w.string(this.title);
                w.string(this.filteredTitle);
                w.f32le(this.healthPercentage);
                w.u16le(this.darkenSky);
                w.varUInt(this.color);
                w.varUInt(this.overlay);
                break;
            case 1:
            case 3:
            case 8:
                w.varInt64(this.playerUniqueEntityId);
                break;
            case 4:
                w.f32le(this.healthPercentage);
                break;
            case 5:
                w.string(this.title);
                w.string(this.filteredTitle);
                break;
            case 6:
                w.u16le(this.darkenSky);
                w.varUInt(this.color);
                w.varUInt(this.overlay);
                break;
            case 7:
                w.varUInt(this.color);
                w.varUInt(this.overlay);
                break;
        }
    }
}

registerPacket(PacketIds.BossEvent, BossEventPacket);
