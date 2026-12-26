import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

interface ResponseSlot {
    slot: number;
    hotbarSlot: number;
    count: number;
    stackNetworkId: number;
    customName: string;
    filteredCustomName: string;
    durabilityCorrection: number;
}

interface ResponseContainer {
    containerId: number;
    dynamicId: number | null;
    slots: ResponseSlot[];
}

interface StackResponseEntry {
    status: number;
    requestId: number;
    containers: ResponseContainer[];
}

export class ItemStackResponsePacket implements Packet {
    readonly pid = PacketIds.ItemStackResponse;
    entries: StackResponseEntry[] = [];

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;
        const count = r.varUInt();
        this.entries = [];

        for (let i = 0; i !== count; i++) {
            const status = r.u8();
            const requestId = r.varInt();
            const containers: ResponseContainer[] = [];

            const hasContainers = isV2193
                ? r.bool()
                : isV2168
                    ? (r.bool() && r.bool())
                    : (status === 0);

            if (hasContainers) {
                const cCount = r.varUInt();
                for (let c = 0; c !== cCount; c++) {
                    const containerId = r.u8();
                    const dynamicId = r.bool() ? r.u32le() : null;
                    const sCount = r.varUInt();
                    const slots: ResponseSlot[] = [];

                    for (let s = 0; s !== sCount; s++) {
                        const slot = r.u8();
                        const hotbarSlot = r.u8();
                        const itemCount = r.u8();
                        let stackNetworkId = 0;
                        if (isV2193) {
                            if (r.bool()) stackNetworkId = r.varInt();
                        } else if (isV2168) {
                            if (r.bool() && r.bool()) stackNetworkId = r.varInt();
                        } else {
                            stackNetworkId = r.varInt();
                        }
                        const customName = r.string();
                        const filteredCustomName = isV2193
                            ? (r.bool() ? r.string() : '')
                            : r.string();
                        const durabilityCorrection = isV2168 ? r.varInt() : r.varUInt();

                        slots.push({
                            slot,
                            hotbarSlot,
                            count: itemCount,
                            stackNetworkId,
                            customName,
                            filteredCustomName,
                            durabilityCorrection,
                        });
                    }
                    containers.push({ containerId, dynamicId, slots });
                }
            }
            this.entries.push({ status, requestId, containers });
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;
        w.varUInt(this.entries.length);

        for (const e of this.entries) {
            w.u8(e.status);
            w.varInt(e.requestId);

            if (isV2193) {
                const present = e.containers.length > 0;
                w.bool(present);
                if (!present) continue;
            } else if (isV2168) {
                w.bool(true);
                const present = e.containers.length > 0;
                w.bool(present);
                if (!present) continue;
            } else if (e.status !== 0) {
                continue;
            }

            w.varUInt(e.containers.length);
            for (const c of e.containers) {
                w.u8(c.containerId);
                if (c.dynamicId !== null) {
                    w.bool(true);
                    w.u32le(c.dynamicId);
                } else {
                    w.bool(false);
                }

                w.varUInt(c.slots.length);
                for (const s of c.slots) {
                    w.u8(s.slot);
                    w.u8(s.hotbarSlot);
                    w.u8(s.count);
                    if (isV2193) {
                        const hasNetId = s.stackNetworkId > 0;
                        w.bool(hasNetId);
                        if (hasNetId) w.varInt(s.stackNetworkId);
                    } else if (isV2168) {
                        w.bool(true);
                        const hasNetId = s.stackNetworkId > 0;
                        w.bool(hasNetId);
                        if (hasNetId) w.varInt(s.stackNetworkId);
                    } else {
                        w.varInt(s.stackNetworkId);
                    }
                    w.string(s.customName);
                    if (isV2193) {
                        if (s.filteredCustomName.length > 0) {
                            w.bool(true);
                            w.string(s.filteredCustomName);
                        } else {
                            w.bool(false);
                        }
                    } else {
                        w.string(s.filteredCustomName);
                    }
                    if (isV2168) w.varInt(s.durabilityCorrection);
                    else w.varUInt(s.durabilityCorrection);
                }
            }
        }
    }
}

registerPacket(PacketIds.ItemStackResponse, ItemStackResponsePacket);
