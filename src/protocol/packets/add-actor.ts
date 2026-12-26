import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import {
    type EntityDataEntry,
    readEntityDataMap,
    writeEntityDataMap,
} from './set-entity-data.js';

interface EntityAttribute {
    name: string;
    min: number;
    max: number;
    current: number;
}

export class AddActorPacket implements Packet {
    readonly pid = PacketIds.AddActor;
    uniqueEntityId = 0n;
    runtimeEntityId = 0n;
    identifier = '';
    posX = 0;
    posY = 0;
    posZ = 0;
    motX = 0;
    motY = 0;
    motZ = 0;
    pitch = 0;
    yaw = 0;
    headYaw = 0;
    bodyYaw = 0;
    attributes: EntityAttribute[] = [];
    metadata: EntityDataEntry[] = [];
    tail: Buffer = Buffer.alloc(0);
    passengerOfBlockTail: Buffer = Buffer.alloc(0);

    read(r: BinaryReader, protocol: number): void {
        this.uniqueEntityId = r.varInt64();
        this.runtimeEntityId = r.varUInt64();
        this.identifier = r.string();
        this.posX = r.f32le();
        this.posY = r.f32le();
        this.posZ = r.f32le();
        this.motX = r.f32le();
        this.motY = r.f32le();
        this.motZ = r.f32le();
        this.pitch = r.f32le();
        this.yaw = r.f32le();
        this.headYaw = r.f32le();
        this.bodyYaw = r.f32le();

        const attrCount = r.varUInt();
        this.attributes = [];
        for (let i = 0; i < attrCount; i++) {
            this.attributes.push({
                name: r.string(),
                min: r.f32le(),
                max: r.f32le(),
                current: r.f32le(),
            });
        }

        this.metadata = readEntityDataMap(r, protocol);

        const tailStart = r.offset;
        const intPropsCount = r.varUInt();
        for (let i = 0; i < intPropsCount; i++) {
            r.varUInt();
            r.varInt();
        }
        const floatPropsCount = r.varUInt();
        for (let i = 0; i < floatPropsCount; i++) {
            r.varUInt();
            r.f32le();
        }
        const linksCount = r.varUInt();
        for (let i = 0; i < linksCount; i++) {
            r.varInt64();
            r.varInt64();
            r.u8();
            r.bool();
            r.bool();
        }
        this.tail = r.data.subarray(tailStart, r.offset);

        if (protocol >= ProtocolVersions.Protocol1_26_60 && r.remaining > 0) {
            this.passengerOfBlockTail = r.bytes(r.remaining);
        } else {
            this.passengerOfBlockTail = Buffer.alloc(0);
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt64(this.uniqueEntityId);
        w.varUInt64(this.runtimeEntityId);
        w.string(this.identifier);
        w.f32le(this.posX);
        w.f32le(this.posY);
        w.f32le(this.posZ);
        w.f32le(this.motX);
        w.f32le(this.motY);
        w.f32le(this.motZ);
        w.f32le(this.pitch);
        w.f32le(this.yaw);
        w.f32le(this.headYaw);
        w.f32le(this.bodyYaw);

        w.varUInt(this.attributes.length);
        for (const a of this.attributes) {
            w.string(a.name);
            w.f32le(a.min);
            w.f32le(a.max);
            w.f32le(a.current);
        }

        let outMeta = this.metadata;
        if (protocol < ProtocolVersions.Protocol1_26_60) {
            outMeta = outMeta.filter((e) => e.key !== 141);
        }
        if (protocol <= ProtocolVersions.Protocol1_26_10) {
            outMeta = outMeta.filter((e) => e.key !== 139 && e.key !== 140);
        }

        writeEntityDataMap(w, outMeta, protocol);

        if (this.tail.length > 0) {
            w.bytes(this.tail);
        }
        if (protocol >= ProtocolVersions.Protocol1_26_60 && this.passengerOfBlockTail.length > 0) {
            w.bytes(this.passengerOfBlockTail);
        }
    }
}

registerPacket(PacketIds.AddActor, AddActorPacket);
