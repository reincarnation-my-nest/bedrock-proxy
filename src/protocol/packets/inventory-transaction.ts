import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { mapBlockIdToLatest } from '../block-mapper.js';
import { type ItemInstance, readItemOld, writeItemOld } from '../codec/item-codec.js';

interface InventoryActionData {
    sourceType: number;
    windowId: number;
    sourceFlags: number;
    slot: number;
    oldItem: ItemInstance;
    newItem: ItemInstance;
}

interface ItemUseData {
    actions: InventoryActionData[];
    actionType: number;
    triggerType: number;
    blockX: number;
    blockY: number;
    blockZ: number;
    blockFace: number;
    hotbarSlot: number;
    itemInHand: ItemInstance;
    playerPos: [number, number, number];
    clickPos: [number, number, number];
    blockRuntimeId: number;
    clientInteractPrediction: number;
    clientCooldownState: number;
}

export class InventoryTransactionPacket implements Packet {
    readonly pid = PacketIds.InventoryTransaction;
    legacyRequestId = 0;
    legacySlots: { containerId: number; slots: Buffer }[] = [];
    transactionType = 0;
    itemUse: ItemUseData | null = null;
    rest: Buffer = Buffer.alloc(0);

    read(r: BinaryReader, protocol: number): void {
        this.legacyRequestId = r.varInt();
        this.legacySlots = [];
        if (this.legacyRequestId !== 0) {
            const count = r.varUInt();
            for (let i = 0; i < count; i++) {
                const containerId = r.u8();
                const slotsLen = r.varUInt();
                const slots = slotsLen > 0 ? r.bytes(slotsLen) : Buffer.alloc(0);
                this.legacySlots.push({ containerId, slots });
            }
        }

        this.transactionType = r.varUInt();

        if (this.transactionType === 2) {
            const actionsCount = r.varUInt();
            const actions: InventoryActionData[] = [];

            for (let i = 0; i < actionsCount; i++) {
                const sourceType = r.varUInt();
                let windowId = 0;
                let sourceFlags = 0;

                if (sourceType === 0) {
                    windowId = r.varInt();
                } else if (sourceType === 2) {
                    sourceFlags = r.varUInt();
                }

                const slot = r.varUInt();
                const oldItem = readItemOld(r);
                const newItem = readItemOld(r);

                if (protocol < ProtocolVersions.Latest) {
                    oldItem.blockRuntimeId = mapBlockIdToLatest(oldItem.blockRuntimeId, protocol);
                    newItem.blockRuntimeId = mapBlockIdToLatest(newItem.blockRuntimeId, protocol);
                }

                actions.push({
                    sourceType,
                    windowId,
                    sourceFlags,
                    slot,
                    oldItem,
                    newItem,
                });
            }

            const actionType = r.varUInt();
            const triggerType = r.varUInt();
            const blockX = r.varInt();
            const blockY = protocol >= ProtocolVersions.Protocol1_26_10 ? r.varInt() : r.varUInt();
            const blockZ = r.varInt();
            const blockFace = r.varInt();
            const hotbarSlot = r.varInt();
            const itemInHand = readItemOld(r);
            const playerPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
            const clickPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
            let blockRuntimeId = r.varUInt();
            const clientInteractPrediction = r.varUInt();

            if (protocol < ProtocolVersions.Latest) {
                itemInHand.blockRuntimeId = mapBlockIdToLatest(itemInHand.blockRuntimeId, protocol);
                blockRuntimeId = mapBlockIdToLatest(blockRuntimeId, protocol);
            }

            const clientCooldownState = protocol >= ProtocolVersions.Protocol1_26_10 ? r.u8() : 0;

            this.itemUse = {
                actions,
                actionType,
                triggerType,
                blockX,
                blockY,
                blockZ,
                blockFace,
                hotbarSlot,
                itemInHand,
                playerPos,
                clickPos,
                blockRuntimeId,
                clientInteractPrediction,
                clientCooldownState,
            };
            this.rest = Buffer.alloc(0);
        } else {
            this.itemUse = null;
            this.rest = r.remaining > 0 ? r.bytes(r.remaining) : Buffer.alloc(0);
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt(this.legacyRequestId);
        if (this.legacyRequestId !== 0) {
            w.varUInt(this.legacySlots.length);
            for (const s of this.legacySlots) {
                w.u8(s.containerId);
                w.varUInt(s.slots.length);
                if (s.slots.length > 0) w.bytes(s.slots);
            }
        }

        w.varUInt(this.transactionType);

        if (this.transactionType === 2 && this.itemUse) {
            const u = this.itemUse;
            w.varUInt(u.actions.length);

            for (const a of u.actions) {
                w.varUInt(a.sourceType);
                if (a.sourceType === 0) {
                    w.varInt(a.windowId);
                } else if (a.sourceType === 2) {
                    w.varUInt(a.sourceFlags);
                }
                w.varUInt(a.slot);
                writeItemOld(w, a.oldItem, ProtocolVersions.Latest);
                writeItemOld(w, a.newItem, ProtocolVersions.Latest);
            }

            w.varUInt(u.actionType);
            w.varUInt(u.triggerType);
            w.varInt(u.blockX);
            if (protocol >= ProtocolVersions.Protocol1_26_10) {
                w.varInt(u.blockY);
            } else {
                w.varUInt(u.blockY);
            }
            w.varInt(u.blockZ);
            w.varInt(u.blockFace);
            w.varInt(u.hotbarSlot);
            writeItemOld(w, u.itemInHand, ProtocolVersions.Latest);
            w.f32le(u.playerPos[0]);
            w.f32le(u.playerPos[1]);
            w.f32le(u.playerPos[2]);
            w.f32le(u.clickPos[0]);
            w.f32le(u.clickPos[1]);
            w.f32le(u.clickPos[2]);
            w.varUInt(u.blockRuntimeId);
            w.varUInt(u.clientInteractPrediction);

            if (protocol >= ProtocolVersions.Protocol1_26_10) {
                w.u8(u.clientCooldownState);
            }
        } else if (this.rest.length > 0) {
            w.bytes(this.rest);
        }
    }
}

registerPacket(PacketIds.InventoryTransaction, InventoryTransactionPacket);
