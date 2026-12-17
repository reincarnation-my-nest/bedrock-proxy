import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { mapBlockId, mapBlockIdToLatest } from '../block-mapper.js';
import { type ItemInstance, readItemNew, readItemOld, writeItemNew, writeItemOld } from '../codec/item-codec.js';

const FLAG_PERFORM_ITEM_INTERACTION = 1n << 34n;

interface AuthItemUseTransaction {
    legacyRequestId: number;
    legacySlots: { containerId: number; slots: Buffer }[];
    actionsCount: number;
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

export class PlayerAuthInputPacket implements Packet {
    readonly pid = PacketIds.PlayerAuthInput; // 0x90 (144)

    rotX = 0;
    rotY = 0;
    posX = 0;
    posY = 0;
    posZ = 0;
    motionX = 0;
    motionY = 0;
    rotZ = 0;
    inputData = 0n;
    inputMode = 0;
    playMode = 0;
    interactionModel = 0;
    interactRotX = 0;
    interactRotY = 0;
    tick = 0n;
    deltaX = 0;
    deltaY = 0;
    deltaZ = 0;

    itemUse: AuthItemUseTransaction | null = null;
    rest: Buffer = Buffer.alloc(0);

    read(r: BinaryReader, protocol: number): void {
        const isV1001 = protocol >= ProtocolVersions.Protocol1_26_30;

        this.rotX = r.f32le();
        this.rotY = r.f32le();
        this.posX = r.f32le();
        this.posY = r.f32le();
        this.posZ = r.f32le();
        this.motionX = r.f32le();
        this.motionY = r.f32le();
        this.rotZ = r.f32le();
        this.inputData = r.varUInt64();
        this.inputMode = r.varUInt();
        this.playMode = r.varUInt();
        this.interactionModel = r.varUInt();
        this.interactRotX = r.f32le();
        this.interactRotY = r.f32le();
        this.tick = r.varUInt64();
        this.deltaX = r.f32le();
        this.deltaY = r.f32le();
        this.deltaZ = r.f32le();

        if ((this.inputData & FLAG_PERFORM_ITEM_INTERACTION) !== 0n) {
            const legacyRequestId = r.varInt();
            const legacySlots: { containerId: number; slots: Buffer }[] = [];
            if (legacyRequestId < -1 && (legacyRequestId & 1) === 0) {
                const count = r.varUInt();
                for (let i = 0; i < count; i++) {
                    const containerId = r.u8();
                    const slotsLen = r.varUInt();
                    const slots = slotsLen > 0 ? r.bytes(slotsLen) : Buffer.alloc(0);
                    legacySlots.push({ containerId, slots });
                }
            }

            const actionsCount = r.varUInt();
            if (actionsCount > 0) {
                throw new Error(`PlayerAuthInput ItemUse with ${actionsCount} actions not implemented`);
            }

            const actionType = r.varUInt();
            const triggerType = r.varUInt();
            const blockX = r.varInt();
            const blockY = protocol >= ProtocolVersions.Protocol1_26_10 ? r.varInt() : r.varUInt();
            const blockZ = r.varInt();
            const blockFace = r.varInt();
            const hotbarSlot = r.varInt();
            const itemInHand = isV1001 ? readItemNew(r) : readItemOld(r);
            const playerPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
            const clickPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
            let blockRuntimeId = r.varUInt();
            const clientInteractPrediction = isV1001 ? r.u8() : r.varUInt();

            if (protocol < ProtocolVersions.Latest) {
                itemInHand.blockRuntimeId = mapBlockIdToLatest(itemInHand.blockRuntimeId, protocol);
                blockRuntimeId = mapBlockIdToLatest(blockRuntimeId, protocol);
            }

            const clientCooldownState = protocol >= ProtocolVersions.Protocol1_26_10 ? r.u8() : 0;

            this.itemUse = {
                legacyRequestId,
                legacySlots,
                actionsCount,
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
        } else {
            this.itemUse = null;
        }

        this.rest = r.remaining > 0 ? r.bytes(r.remaining) : Buffer.alloc(0);
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV1001 = protocol >= ProtocolVersions.Protocol1_26_30;

        w.f32le(this.rotX);
        w.f32le(this.rotY);
        w.f32le(this.posX);
        w.f32le(this.posY);
        w.f32le(this.posZ);
        w.f32le(this.motionX);
        w.f32le(this.motionY);
        w.f32le(this.rotZ);
        w.varUInt64(this.inputData);
        w.varUInt(this.inputMode);
        w.varUInt(this.playMode);
        w.varUInt(this.interactionModel);
        w.f32le(this.interactRotX);
        w.f32le(this.interactRotY);
        w.varUInt64(this.tick);
        w.f32le(this.deltaX);
        w.f32le(this.deltaY);
        w.f32le(this.deltaZ);

        if ((this.inputData & FLAG_PERFORM_ITEM_INTERACTION) !== 0n && this.itemUse) {
            const u = this.itemUse;
            w.varInt(u.legacyRequestId);
            if (u.legacyRequestId < -1 && (u.legacyRequestId & 1) === 0) {
                w.varUInt(u.legacySlots.length);
                for (const s of u.legacySlots) {
                    w.u8(s.containerId);
                    w.varUInt(s.slots.length);
                    if (s.slots.length > 0) w.bytes(s.slots);
                }
            }

            w.varUInt(u.actionsCount);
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
            if (isV1001) {
                writeItemNew(w, u.itemInHand, protocol);
            } else {
                writeItemOld(w, u.itemInHand, protocol);
            }
            w.f32le(u.playerPos[0]);
            w.f32le(u.playerPos[1]);
            w.f32le(u.playerPos[2]);
            w.f32le(u.clickPos[0]);
            w.f32le(u.clickPos[1]);
            w.f32le(u.clickPos[2]);
            w.varUInt(isV1001 ? u.blockRuntimeId : mapBlockId(u.blockRuntimeId, protocol));
            if (isV1001) {
                w.u8(u.clientInteractPrediction);
            } else {
                w.varUInt(u.clientInteractPrediction);
            }

            if (protocol >= ProtocolVersions.Protocol1_26_10) {
                w.u8(u.clientCooldownState);
            }
        }

        if (this.rest.length > 0) {
            w.bytes(this.rest);
        }
    }
}

registerPacket(PacketIds.PlayerAuthInput, PlayerAuthInputPacket);
