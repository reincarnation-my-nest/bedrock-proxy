import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

const MOVE_MODE_TELEPORT = 2;

export class MovePlayerPacket implements Packet {
    readonly pid = PacketIds.MovePlayer;

    runtimeEntityId = 0n;
    posX = 0;
    posY = 0;
    posZ = 0;
    pitch = 0;
    yaw = 0;
    headYaw = 0;
    mode = 0;
    onGround = false;
    riddenEntityRuntimeId = 0n;
    teleportData: { cause: number; sourceEntityType: number } | null = null;
    tick = 0n;

    read(r: BinaryReader, protocol: number): void {
        this.runtimeEntityId = r.varUInt64();
        this.posX = r.f32le();
        this.posY = r.f32le();
        this.posZ = r.f32le();
        this.pitch = r.f32le();
        this.yaw = r.f32le();
        this.headYaw = r.f32le();
        this.mode = r.u8();
        this.onGround = r.bool();
        this.riddenEntityRuntimeId = r.varUInt64();

        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            this.teleportData = r.bool()
                ? { cause: r.i32le(), sourceEntityType: r.i32le() }
                : null;
        } else if (this.mode === MOVE_MODE_TELEPORT) {
            this.teleportData = { cause: r.i32le(), sourceEntityType: r.i32le() };
        } else {
            this.teleportData = null;
        }

        this.tick = r.varUInt64();
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varUInt64(this.runtimeEntityId);
        w.f32le(this.posX);
        w.f32le(this.posY);
        w.f32le(this.posZ);
        w.f32le(this.pitch);
        w.f32le(this.yaw);
        w.f32le(this.headYaw);
        w.u8(this.mode);
        w.bool(this.onGround);
        w.varUInt64(this.riddenEntityRuntimeId);

        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            if (this.teleportData !== null) {
                w.bool(true);
                w.i32le(this.teleportData.cause);
                w.i32le(this.teleportData.sourceEntityType);
            } else {
                w.bool(false);
            }
        } else if (this.mode === MOVE_MODE_TELEPORT) {
            const td = this.teleportData ?? { cause: 0, sourceEntityType: 0 };
            w.i32le(td.cause);
            w.i32le(td.sourceEntityType);
        }

        w.varUInt64(this.tick);
    }
}

registerPacket(PacketIds.MovePlayer, MovePlayerPacket);
