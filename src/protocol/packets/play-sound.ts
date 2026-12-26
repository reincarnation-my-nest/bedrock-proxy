import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export class PlaySoundPacket implements Packet {
    readonly pid = PacketIds.PlaySound;
    name = '';
    posX = 0;
    posY = 0;
    posZ = 0;
    volume = 1;
    pitch = 1;
    loopCount = -1;
    bypassListenerRangeCheck = false;
    handle: bigint | null = null;
    playbackPositionSeconds: number | null = null;

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;

        this.name = r.string();
        this.posX = r.varInt();
        this.posY = r.varInt();
        this.posZ = r.varInt();
        this.volume = r.f32le();
        this.pitch = r.f32le();
        this.loopCount = isV2168 ? r.varInt() : -1;
        this.bypassListenerRangeCheck = isV2193 ? r.bool() : false;

        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            this.handle = r.bool() ? r.u64le() : null;
        } else {
            this.handle = null;
        }

        this.playbackPositionSeconds = isV2193 && r.bool() ? r.f32le() : null;
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;

        w.string(this.name);
        w.varInt(this.posX);
        w.varInt(this.posY);
        w.varInt(this.posZ);
        w.f32le(this.volume);
        w.f32le(this.pitch);

        if (isV2168) {
            w.varInt(this.loopCount);
        }
        if (isV2193) {
            w.bool(this.bypassListenerRangeCheck);
        }

        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            if (this.handle !== null) {
                w.bool(true);
                w.u64le(this.handle);
            } else {
                w.bool(false);
            }
        }

        if (isV2193) {
            if (this.playbackPositionSeconds !== null) {
                w.bool(true);
                w.f32le(this.playbackPositionSeconds);
            } else {
                w.bool(false);
            }
        }
    }
}

registerPacket(PacketIds.PlaySound, PlaySoundPacket);
