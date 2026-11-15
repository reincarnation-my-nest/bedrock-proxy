import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export class LevelSoundEventPacket implements Packet {
    readonly pid = PacketIds.LevelSoundEvent;
    soundId = 0;
    posX = 0;
    posY = 0;
    posZ = 0;
    extraData = 0;
    entityType = '';
    isBabyMob = false;
    isGlobal = false;
    entityUniqueId = -1n;
    fireAtPosition: [number, number, number] | null = null;

    read(r: BinaryReader, protocol: number): void {
        this.soundId = r.varUInt();
        this.posX = r.f32le();
        this.posY = r.f32le();
        this.posZ = r.f32le();
        this.extraData = r.varInt();
        this.entityType = r.string();
        this.isBabyMob = r.bool();
        this.isGlobal = r.bool();
        this.entityUniqueId = r.i64le();

        if (protocol > ProtocolVersions.Protocol1_26_10) {
            this.fireAtPosition = r.bool() ? [r.f32le(), r.f32le(), r.f32le()] : null;
        } else {
            this.fireAtPosition = null;
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const outSoundId = protocol <= ProtocolVersions.Protocol1_26_10 && this.soundId >= 600
            ? 599
            : this.soundId;

        w.varUInt(outSoundId);
        w.f32le(this.posX);
        w.f32le(this.posY);
        w.f32le(this.posZ);
        w.varInt(this.extraData);
        w.string(this.entityType);
        w.bool(this.isBabyMob);
        w.bool(this.isGlobal);
        w.i64le(this.entityUniqueId);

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

registerPacket(PacketIds.LevelSoundEvent, LevelSoundEventPacket);
