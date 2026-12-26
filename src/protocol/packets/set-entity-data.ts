import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export interface EntityDataEntry {
    key: number;
    type: number;
    value: unknown;
}

export function readEntityDataMap(r: BinaryReader, protocol: number): EntityDataEntry[] {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    const count = r.varUInt();
    const list: EntityDataEntry[] = [];

    for (let i = 0; i < count; i++) {
        const key = r.varUInt();
        const type = r.varUInt();

        if (isV2168) {
            const legacyType = r.u8();
            if (legacyType !== type) {
                throw new Error(`EntityData type mismatch: ${legacyType} !== ${type} for key ${key}`);
            }
        }

        let value: unknown;

        switch (type) {
            case 0: // BYTE
                value = r.i8();
                break;
            case 1: // SHORT
                value = r.i16le();
                break;
            case 2: // INT
                value = r.varInt();
                break;
            case 3: // FLOAT
                value = r.f32le();
                break;
            case 4: // STRING
                value = r.string();
                break;
            case 5: { // NBT (CompoundTag)
                const start = r.offset;
                skipCompoundTag(r);
                value = r.data.subarray(start, r.offset);
                break;
            }
            case 6: // POS (BlockPos: 3x varInt)
                value = [r.varInt(), r.varInt(), r.varInt()];
                break;
            case 7: // LONG
                value = r.varInt64();
                break;
            case 8: // VECTOR3F
                value = [r.f32le(), r.f32le(), r.f32le()];
                break;
            default:
                throw new Error(`Unknown EntityDataFormat type: ${type} for key ${key}`);
        }

        list.push({ key, type, value });
    }

    return list;
}

export function writeEntityDataMap(w: BinaryWriter, list: EntityDataEntry[], protocol: number): void {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    w.varUInt(list.length);

    for (const entry of list) {
        w.varUInt(entry.key);
        w.varUInt(entry.type);
        if (isV2168) {
            w.u8(entry.type);
        }

        switch (entry.type) {
            case 0:
                w.i8(entry.value as number);
                break;
            case 1:
                w.i16le(entry.value as number);
                break;
            case 2:
                w.varInt(entry.value as number);
                break;
            case 3:
                w.f32le(entry.value as number);
                break;
            case 4:
                w.string(entry.value as string);
                break;
            case 5:
                w.bytes(entry.value as Buffer);
                break;
            case 6: {
                const [x, y, z] = entry.value as [number, number, number];
                w.varInt(x);
                w.varInt(y);
                w.varInt(z);
                break;
            }
            case 7:
                w.varInt64(entry.value as bigint);
                break;
            case 8: {
                const [x, y, z] = entry.value as [number, number, number];
                w.f32le(x);
                w.f32le(y);
                w.f32le(z);
                break;
            }
        }
    }
}

function skipCompoundTag(r: BinaryReader): void {
    const rootId = r.u8();
    if (rootId === 0) return;
    r.string();
    skipTagPayload(r, rootId);
}

function skipTagPayload(r: BinaryReader, tagId: number): void {
    switch (tagId) {
        case 1: r.skip(1); break;
        case 2: r.skip(2); break;
        case 3: r.varInt(); break;
        case 4: r.varInt64(); break;
        case 5: r.skip(4); break;
        case 6: r.skip(8); break;
        case 7: { const len = r.varInt(); r.skip(len); break; }
        case 8: r.string(); break;
        case 9: {
            const elemId = r.u8();
            const len = r.varInt();
            for (let i = 0; i < len; i++) skipTagPayload(r, elemId);
            break;
        }
        case 10: {
            while (true) {
                const id = r.u8();
                if (id === 0) break;
                r.string();
                skipTagPayload(r, id);
            }
            break;
        }
        case 11: { const len = r.varInt(); for (let i = 0; i < len; i++) r.varInt(); break; }
        case 12: { const len = r.varInt(); for (let i = 0; i < len; i++) r.varInt64(); break; }
    }
}

export class SetEntityDataPacket implements Packet {
    readonly pid = PacketIds.SetEntityData;
    runtimeEntityId = 0n;
    metadata: EntityDataEntry[] = [];
    tail: Buffer = Buffer.alloc(0);

    read(r: BinaryReader, protocol: number): void {
        this.runtimeEntityId = r.varUInt64();
        this.metadata = readEntityDataMap(r, protocol);
        this.tail = r.remaining > 0 ? r.bytes(r.remaining) : Buffer.alloc(0);
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varUInt64(this.runtimeEntityId);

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
    }
}

registerPacket(PacketIds.SetEntityData, SetEntityDataPacket);
