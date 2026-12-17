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
            case 0: // CREATE
                this.title = r.string();
                this.filteredTitle = r.string();
                this.healthPercentage = r.f32le();
                this.darkenSky = r.u16le();
                this.color = r.varUInt();
                this.overlay = r.varUInt();
                break;
            case 1: // REGISTER_PLAYER
            case 3: // UNREGISTER_PLAYER
            case 8: // QUERY
                this.playerUniqueEntityId = r.varInt64();
                break;
            case 4: // UPDATE_PERCENTAGE
                this.healthPercentage = r.f32le();
                break;
            case 5: // UPDATE_NAME
                this.title = r.string();
                this.filteredTitle = r.string();
                break;
            case 6: // UPDATE_PROPERTIES
                this.darkenSky = r.u16le();
                this.color = r.varUInt();
                this.overlay = r.varUInt();
                break;
            case 7: // UPDATE_STYLE
                this.color = r.varUInt();
                this.overlay = r.varUInt();
                break;
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt64(this.bossUniqueEntityId);

        if (protocol >= ProtocolVersions.Latest) {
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
            case 0: // CREATE
                w.string(this.title);
                w.string(this.filteredTitle);
                w.f32le(this.healthPercentage);
                w.u16le(this.darkenSky);
                w.varUInt(this.color);
                w.varUInt(this.overlay);
                break;
            case 1: // REGISTER_PLAYER
            case 3: // UNREGISTER_PLAYER
            case 8: // QUERY
                w.varInt64(this.playerUniqueEntityId);
                break;
            case 4: // UPDATE_PERCENTAGE
                w.f32le(this.healthPercentage);
                break;
            case 5: // UPDATE_NAME
                w.string(this.title);
                w.string(this.filteredTitle);
                break;
            case 6: // UPDATE_PROPERTIES
                w.u16le(this.darkenSky);
                w.varUInt(this.color);
                w.varUInt(this.overlay);
                break;
            case 7: // UPDATE_STYLE
                w.varUInt(this.color);
                w.varUInt(this.overlay);
                break;
        }
    }
}

registerPacket(PacketIds.BossEvent, BossEventPacket);
