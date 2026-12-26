import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

const FLAG_HAS_X = 1 << 0;
const FLAG_HAS_Y = 1 << 1;
const FLAG_HAS_Z = 1 << 2;
const FLAG_HAS_ROT_X = 1 << 3;
const FLAG_HAS_ROT_Y = 1 << 4;
const FLAG_HAS_ROT_Z = 1 << 5;
const FLAG_ON_GROUND = 1 << 6;
const FLAG_TELEPORT = 1 << 7;
const FLAG_FORCE_MOVE = 1 << 8;

export class MoveActorDeltaPacket implements Packet {
    readonly pid = PacketIds.MoveActorDelta;

    runtimeEntityId = 0n;
    posX: number | null = null;
    posY: number | null = null;
    posZ: number | null = null;
    rotX: number | null = null;
    rotY: number | null = null;
    rotYHead: number | null = null;

    onGround = false;
    forceMove = false;
    forceMoveLocalEntity = false;
    forceCompletion = false;
    tick = 0n;

    read(r: BinaryReader, protocol: number): void {
        this.runtimeEntityId = r.varUInt64();

        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            this.posX = r.bool() ? r.f32le() : null;
            this.posY = r.bool() ? r.f32le() : null;
            this.posZ = r.bool() ? r.f32le() : null;
            this.rotX = r.bool() ? r.u8() : null;
            this.rotY = r.bool() ? r.u8() : null;
            this.rotYHead = r.bool() ? r.u8() : null;

            this.onGround = r.bool();
            this.forceMove = r.bool();
            this.forceMoveLocalEntity = r.bool();
            this.forceCompletion = r.bool();
        } else {
            const flags = r.u16le();
            this.posX = (flags & FLAG_HAS_X) !== 0 ? r.f32le() : null;
            this.posY = (flags & FLAG_HAS_Y) !== 0 ? r.f32le() : null;
            this.posZ = (flags & FLAG_HAS_Z) !== 0 ? r.f32le() : null;
            this.rotX = (flags & FLAG_HAS_ROT_X) !== 0 ? r.u8() : null;
            this.rotY = (flags & FLAG_HAS_ROT_Y) !== 0 ? r.u8() : null;
            this.rotYHead = (flags & FLAG_HAS_ROT_Z) !== 0 ? r.u8() : null;

            this.onGround = (flags & FLAG_ON_GROUND) !== 0;
            this.forceMove = (flags & (FLAG_TELEPORT | FLAG_FORCE_MOVE)) !== 0;
            this.forceMoveLocalEntity = false;
            this.forceCompletion = false;
        }

        if (protocol >= ProtocolVersions.Protocol1_26_50) {
            this.tick = r.varUInt64();
        } else {
            this.tick = 0n;
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varUInt64(this.runtimeEntityId);

        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            if (this.posX !== null) { w.bool(true); w.f32le(this.posX); } else w.bool(false);
            if (this.posY !== null) { w.bool(true); w.f32le(this.posY); } else w.bool(false);
            if (this.posZ !== null) { w.bool(true); w.f32le(this.posZ); } else w.bool(false);
            if (this.rotX !== null) { w.bool(true); w.u8(this.rotX); } else w.bool(false);
            if (this.rotY !== null) { w.bool(true); w.u8(this.rotY); } else w.bool(false);
            if (this.rotYHead !== null) { w.bool(true); w.u8(this.rotYHead); } else w.bool(false);

            w.bool(this.onGround);
            w.bool(this.forceMove);
            w.bool(this.forceMoveLocalEntity);
            w.bool(this.forceCompletion);
        } else {
            let flags = 0;
            if (this.posX !== null) flags |= FLAG_HAS_X;
            if (this.posY !== null) flags |= FLAG_HAS_Y;
            if (this.posZ !== null) flags |= FLAG_HAS_Z;
            if (this.rotX !== null) flags |= FLAG_HAS_ROT_X;
            if (this.rotY !== null) flags |= FLAG_HAS_ROT_Y;
            if (this.rotYHead !== null) flags |= FLAG_HAS_ROT_Z;
            if (this.onGround) flags |= FLAG_ON_GROUND;
            if (this.forceMove) flags |= FLAG_FORCE_MOVE | FLAG_TELEPORT;

            w.u16le(flags);
            if (this.posX !== null) w.f32le(this.posX);
            if (this.posY !== null) w.f32le(this.posY);
            if (this.posZ !== null) w.f32le(this.posZ);
            if (this.rotX !== null) w.u8(this.rotX);
            if (this.rotY !== null) w.u8(this.rotY);
            if (this.rotYHead !== null) w.u8(this.rotYHead);
        }

        if (protocol >= ProtocolVersions.Protocol1_26_50) {
            w.varUInt64(this.tick);
        }
    }
}

registerPacket(PacketIds.MoveActorDelta, MoveActorDeltaPacket);
