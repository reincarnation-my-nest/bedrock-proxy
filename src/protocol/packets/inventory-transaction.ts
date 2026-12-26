import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { mapBlockId, mapBlockIdToLatest } from '../block-mapper.js';
import {
    type ItemInstance,
    readItemNew,
    readItemOld,
    writeItemNew,
    writeItemOld,
} from '../codec/item-codec.js';

interface InventoryActionData {
    sourceType: number;
    windowId: number;
    sourceFlags: number;
    slot: number;
    oldItem: ItemInstance;
    newItem: ItemInstance;
}

interface ItemUseData {
    actionType: number;
    triggerType: number;
    blockX: number;
    blockY: number;
    blockZ: number;
    blockFace: number;
    hotbarSlot: number;
    hand: number;
    itemInHand: ItemInstance;
    playerPos: [number, number, number];
    clickPos: [number, number, number];
    blockRuntimeId: number;
    clientInteractPrediction: number;
    clientCooldownState: number;
}

interface ItemUseOnEntityData {
    runtimeEntityId: bigint;
    actionType: number;
    hotbarSlot: number;
    hand: number;
    itemInHand: ItemInstance;
    playerPos: [number, number, number];
    clickPos: [number, number, number];
}

interface ItemReleaseData {
    actionType: number;
    hotbarSlot: number;
    itemInHand: ItemInstance;
    headPos: [number, number, number];
    hand: number;
}

function readItem(r: BinaryReader, protocol: number): ItemInstance {
    return protocol >= ProtocolVersions.Protocol1_26_20 ? readItemNew(r, protocol) : readItemOld(r);
}

function writeItem(w: BinaryWriter, item: ItemInstance, protocol: number): void {
    if (protocol >= ProtocolVersions.Protocol1_26_20) {
        writeItemNew(w, item, protocol);
    } else {
        writeItemOld(w, item, protocol);
    }
}

export class InventoryTransactionPacket implements Packet {
    readonly pid = PacketIds.InventoryTransaction;
    legacyRequestId = 0;
    legacySlots: { containerId: number; slots: Buffer }[] = [];
    transactionType = 0;
    actions: InventoryActionData[] = [];
    itemUse: ItemUseData | null = null;
    itemUseOnEntity: ItemUseOnEntityData | null = null;
    itemRelease: ItemReleaseData | null = null;
    rest: Buffer = Buffer.alloc(0);

    read(r: BinaryReader, protocol: number): void {
        const isV1001 = protocol >= ProtocolVersions.Protocol1_26_30;
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;
        const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;

        this.legacyRequestId = r.varInt();
        this.legacySlots = [];
        if (isV1001) {
            if (r.bool()) {
                const count = r.varUInt();
                for (let i = 0; i !== count; i++) {
                    const containerId = r.u8();
                    const slotsLen = r.varUInt();
                    const slots = slotsLen > 0 ? r.bytes(slotsLen) : Buffer.alloc(0);
                    this.legacySlots.push({ containerId, slots });
                }
            }
        } else if (this.legacyRequestId !== 0) {
            const count = r.varUInt();
            for (let i = 0; i !== count; i++) {
                const containerId = r.u8();
                const slotsLen = r.varUInt();
                const slots = slotsLen > 0 ? r.bytes(slotsLen) : Buffer.alloc(0);
                this.legacySlots.push({ containerId, slots });
            }
        }

        if (isV1001 && !isV2193 && !r.bool()) {
            throw new Error('InventoryTransaction v1001: expected transactionType');
        }
        this.transactionType = r.varUInt();

        if (isV1001 && !isV2193 && !r.bool()) {
            throw new Error('InventoryTransaction v1001: expected actions');
        }

        const actionsCount = r.varUInt();
        this.actions = [];
        for (let i = 0; i !== actionsCount; i++) {
            const sourceType = r.varUInt();
            let windowId = 0;
            let sourceFlags = 0;

            if (isV2193) {
                if (r.bool()) windowId = r.i8();
                if (r.bool()) sourceFlags = r.varUInt();
            } else if (isV1001) {
                if (r.bool() && r.bool()) windowId = r.i8();
                if (r.bool() && r.bool()) sourceFlags = r.varUInt();
            } else {
                if (sourceType === 0 || sourceType === 99999 || sourceType === 100) {
                    windowId = r.varInt();
                } else if (sourceType === 2) {
                    sourceFlags = r.varUInt();
                }
            }

            const slot = r.varUInt();
            const oldItem = readItem(r, protocol);
            const newItem = readItem(r, protocol);

            if (!isV1001) {
                if (oldItem.blockRuntimeId !== 0) {
                    oldItem.blockRuntimeId = mapBlockIdToLatest(oldItem.blockRuntimeId, protocol);
                }
                if (newItem.blockRuntimeId !== 0) {
                    newItem.blockRuntimeId = mapBlockIdToLatest(newItem.blockRuntimeId, protocol);
                }
            }

            this.actions.push({ sourceType, windowId, sourceFlags, slot, oldItem, newItem });
        }

        this.itemUse = null;
        this.itemUseOnEntity = null;
        this.itemRelease = null;

        if (this.transactionType === 2) {
            const actionType = isV1001 ? r.varInt() : r.varUInt();
            const triggerType = isV1001 ? r.u8() : r.varUInt();
            const blockX = r.varInt();
            const blockY = protocol >= ProtocolVersions.Protocol1_26_10 ? r.varInt() : r.varUInt();
            const blockZ = r.varInt();
            const blockFace = isV1001 ? r.u8() : r.varInt();
            const hotbarSlot = r.varInt();
            const hand = isV2193 ? r.u8() : 0;
            const itemInHand = readItem(r, protocol);
            const playerPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
            const clickPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
            let blockRuntimeId = r.varUInt();
            const clientInteractPrediction = isV1001 ? r.u8() : r.varUInt();
            const clientCooldownState = protocol >= ProtocolVersions.Protocol1_26_10 ? r.u8() : 0;
            if (!isV1001) {
                if (itemInHand.blockRuntimeId !== 0) {
                    itemInHand.blockRuntimeId = mapBlockIdToLatest(itemInHand.blockRuntimeId, protocol);
                }
                blockRuntimeId = mapBlockIdToLatest(blockRuntimeId, protocol);
            }

            this.itemUse = {
                actionType,
                triggerType,
                blockX,
                blockY,
                blockZ,
                blockFace,
                hotbarSlot,
                hand,
                itemInHand,
                playerPos,
                clickPos,
                blockRuntimeId,
                clientInteractPrediction,
                clientCooldownState,
            };
            this.rest = Buffer.alloc(0);
        } else if (this.transactionType === 3) {
            const runtimeEntityId = r.varUInt64();
            const actionType = isV1001 ? r.varInt() : r.varUInt();
            const hotbarSlot = r.varInt();
            const hand = isV2225 ? r.u8() : 0;
            const itemInHand = readItem(r, protocol);
            const playerPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
            const clickPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];

            if (!isV1001 && itemInHand.blockRuntimeId !== 0) {
                itemInHand.blockRuntimeId = mapBlockIdToLatest(itemInHand.blockRuntimeId, protocol);
            }

            this.itemUseOnEntity = {
                runtimeEntityId,
                actionType,
                hotbarSlot,
                hand,
                itemInHand,
                playerPos,
                clickPos,
            };
            this.rest = Buffer.alloc(0);
        } else if (this.transactionType === 4) {
            const actionType = isV1001 ? r.varInt() : r.varUInt();
            const hotbarSlot = r.varInt();
            const itemInHand = readItem(r, protocol);
            const headPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
            const hand = isV2225 ? r.u8() : 0;

            if (!isV1001 && itemInHand.blockRuntimeId !== 0) {
                itemInHand.blockRuntimeId = mapBlockIdToLatest(itemInHand.blockRuntimeId, protocol);
            }

            this.itemRelease = {
                actionType,
                hotbarSlot,
                itemInHand,
                headPos,
                hand,
            };
            this.rest = Buffer.alloc(0);
        } else {
            this.rest = r.remaining > 0 ? r.bytes(r.remaining) : Buffer.alloc(0);
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV1001 = protocol >= ProtocolVersions.Protocol1_26_30;
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;
        const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;

        w.varInt(this.legacyRequestId);
        if (isV1001) {
            const hasLegacy = this.legacyRequestId < -1 && (this.legacyRequestId & 1) === 0;
            w.bool(hasLegacy);
            if (hasLegacy) {
                w.varUInt(this.legacySlots.length);
                for (const s of this.legacySlots) {
                    w.u8(s.containerId);
                    w.varUInt(s.slots.length);
                    if (s.slots.length > 0) w.bytes(s.slots);
                }
            }
        } else if (this.legacyRequestId !== 0) {
            w.varUInt(this.legacySlots.length);
            for (const s of this.legacySlots) {
                w.u8(s.containerId);
                w.varUInt(s.slots.length);
                if (s.slots.length > 0) w.bytes(s.slots);
            }
        }

        if (isV1001 && !isV2193) w.bool(true);
        w.varUInt(this.transactionType);

        if (isV1001 && !isV2193) w.bool(true);
        w.varUInt(this.actions.length);

        for (const a of this.actions) {
            w.varUInt(a.sourceType);
            if (isV2193) {
                if (a.sourceType === 0 || a.sourceType === 99999 || a.sourceType === 100) {
                    w.bool(true);
                    w.i8(a.windowId);
                } else {
                    w.bool(false);
                }
                if (a.sourceType === 2) {
                    w.bool(true);
                    w.varUInt(a.sourceFlags);
                } else {
                    w.bool(false);
                }
            } else if (isV1001) {
                w.bool(true);
                if (a.sourceType === 0 || a.sourceType === 99999 || a.sourceType === 100) {
                    w.bool(true);
                    w.i8(a.windowId);
                } else {
                    w.bool(false);
                }
                w.bool(true);
                if (a.sourceType === 2) {
                    w.bool(true);
                    w.varUInt(a.sourceFlags);
                } else {
                    w.bool(false);
                }
            } else {
                if (a.sourceType === 0 || a.sourceType === 99999 || a.sourceType === 100) {
                    w.varInt(a.windowId);
                } else if (a.sourceType === 2) {
                    w.varUInt(a.sourceFlags);
                }
            }

            w.varUInt(a.slot);
            writeItem(w, a.oldItem, protocol);
            writeItem(w, a.newItem, protocol);
        }

        if (this.transactionType === 2 && this.itemUse) {
            const u = this.itemUse;
            if (isV1001) w.varInt(u.actionType);
            else w.varUInt(u.actionType);

            if (isV1001) w.u8(u.triggerType);
            else w.varUInt(u.triggerType);

            w.varInt(u.blockX);
            if (protocol >= ProtocolVersions.Protocol1_26_10) w.varInt(u.blockY);
            else w.varUInt(u.blockY);
            w.varInt(u.blockZ);

            if (isV1001) w.u8(u.blockFace);
            else w.varInt(u.blockFace);

            w.varInt(u.hotbarSlot);
            if (isV2193) w.u8(u.hand);
            writeItem(w, u.itemInHand, protocol);
            w.f32le(u.playerPos[0]);
            w.f32le(u.playerPos[1]);
            w.f32le(u.playerPos[2]);
            w.f32le(u.clickPos[0]);
            w.f32le(u.clickPos[1]);
            w.f32le(u.clickPos[2]);
            w.varUInt(isV1001 ? u.blockRuntimeId : mapBlockId(u.blockRuntimeId, protocol));

            if (isV1001) w.u8(u.clientInteractPrediction);
            else w.varUInt(u.clientInteractPrediction);

            if (protocol >= ProtocolVersions.Protocol1_26_10) {
                w.u8(u.clientCooldownState);
            }
        } else if (this.transactionType === 3 && this.itemUseOnEntity) {
            const u = this.itemUseOnEntity;
            w.varUInt64(u.runtimeEntityId);
            if (isV1001) w.varInt(u.actionType);
            else w.varUInt(u.actionType);
            w.varInt(u.hotbarSlot);
            if (isV2225) w.u8(u.hand);
            writeItem(w, u.itemInHand, protocol);
            w.f32le(u.playerPos[0]);
            w.f32le(u.playerPos[1]);
            w.f32le(u.playerPos[2]);
            w.f32le(u.clickPos[0]);
            w.f32le(u.clickPos[1]);
            w.f32le(u.clickPos[2]);
        } else if (this.transactionType === 4 && this.itemRelease) {
            const u = this.itemRelease;
            if (isV1001) w.varInt(u.actionType);
            else w.varUInt(u.actionType);
            w.varInt(u.hotbarSlot);
            writeItem(w, u.itemInHand, protocol);
            w.f32le(u.headPos[0]);
            w.f32le(u.headPos[1]);
            w.f32le(u.headPos[2]);
            if (isV2225) w.u8(u.hand);
        } else if (this.rest.length > 0) {
            w.bytes(this.rest);
        }
    }
}

registerPacket(PacketIds.InventoryTransaction, InventoryTransactionPacket);
