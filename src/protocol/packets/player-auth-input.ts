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
import { readStackRequestEntry, type StackRequestEntry, writeStackRequestEntry } from './item-stack-request.js';

const INPUT_FLAG_PERFORM_ITEM_INTERACTION = 33;
const INPUT_FLAG_PERFORM_ITEM_STACK_REQUEST = 34;
const INPUT_FLAG_PERFORM_BLOCK_ACTIONS = 35;
const INPUT_FLAG_CLIENT_PREDICTED_VEHICLE = 56;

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
    hand: number;
    itemInHand: ItemInstance;
    playerPos: [number, number, number];
    clickPos: [number, number, number];
    blockRuntimeId: number;
    clientInteractPrediction: number;
    clientCooldownState: number;
}

interface PlayerBlockAction {
    action: number;
    blockX: number;
    blockY: number;
    blockZ: number;
    face: number;
}

function isLegacyBlockActionWithPos(action: number): boolean {
    return action === 0 || action === 1 || action === 18 || action === 26 || action === 27;
}

function readOptionalPresence(r: BinaryReader, isV2193: boolean): boolean {
    if (isV2193) return r.bool();
    const outer = r.bool();
    if (!outer) return false;
    return r.bool();
}

function writeOptionalPresence(w: BinaryWriter, present: boolean, isV2193: boolean): void {
    if (!isV2193) w.bool(true);
    w.bool(present);
}

export class PlayerAuthInputPacket implements Packet {
    readonly pid = PacketIds.PlayerAuthInput;

    rotX = 0;
    rotY = 0;
    posX = 0;
    posY = 0;
    posZ = 0;
    motionX = 0;
    motionY = 0;
    rotZ = 0;

    inputFlagsPresent = true;
    inputFlags = new Set<number>();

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
    itemStackRequest: StackRequestEntry | null = null;
    blockActions: PlayerBlockAction[] | null = null;
    vehicleRotation: [number, number] | null = null;
    clientPredictedVehicle: bigint | null = null;

    analogueMoveX = 0;
    analogueMoveY = 0;
    cameraOrientation: [number, number, number] = [0, 0, 0];
    rawMoveX = 0;
    rawMoveY = 0;

    rest: Buffer = Buffer.alloc(0);

    read(r: BinaryReader, protocol: number): void {
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        const isV1001 = protocol >= ProtocolVersions.Protocol1_26_30;

        this.rotX = r.f32le();
        this.rotY = r.f32le();
        this.posX = r.f32le();
        this.posY = r.f32le();
        this.posZ = r.f32le();
        this.motionX = r.f32le();
        this.motionY = r.f32le();
        this.rotZ = r.f32le();

        this.inputFlags = new Set<number>();
        if (isV2193) {
            this.inputFlagsPresent = true;
            const count = r.varUInt();
            for (let i = 0; i !== count; i++) {
                this.inputFlags.add(r.varInt());
            }
        } else if (isV2168) {
            this.inputFlagsPresent = r.bool();
            if (this.inputFlagsPresent) {
                const count = r.varUInt();
                for (let i = 0; i !== count; i++) {
                    this.inputFlags.add(r.varInt());
                }
            }
        } else {
            this.inputFlagsPresent = true;
            const bits = r.varUInt64();
            for (let i = 0; i !== 65; i++) {
                if ((bits & (1n << BigInt(i))) !== 0n) {
                    this.inputFlags.add(i);
                }
            }
        }

        this.inputMode = r.varUInt();
        this.playMode = r.varUInt();
        this.interactionModel = isV2168 ? r.varInt() : r.varUInt();
        this.interactRotX = r.f32le();
        this.interactRotY = r.f32le();
        this.tick = r.varUInt64();
        this.deltaX = r.f32le();
        this.deltaY = r.f32le();
        this.deltaZ = r.f32le();

        const hasItemUse = isV2168
            ? readOptionalPresence(r, isV2193)
            : this.inputFlags.has(INPUT_FLAG_PERFORM_ITEM_INTERACTION);

        if (hasItemUse) {
            this.itemUse = this.readItemUse(r, protocol, isV2193, isV2168, isV1001);
        } else {
            this.itemUse = null;
        }

        const hasStackReq = isV2168
            ? readOptionalPresence(r, isV2193)
            : this.inputFlags.has(INPUT_FLAG_PERFORM_ITEM_STACK_REQUEST);

        if (hasStackReq) {
            this.itemStackRequest = readStackRequestEntry(r, protocol);
        } else {
            this.itemStackRequest = null;
        }

        const hasBlockActions = isV2168
            ? readOptionalPresence(r, isV2193)
            : this.inputFlags.has(INPUT_FLAG_PERFORM_BLOCK_ACTIONS);

        if (hasBlockActions) {
            const count = isV2168 ? r.varUInt() : r.varInt();
            this.blockActions = [];
            for (let i = 0; i !== count; i++) {
                const action = r.varInt();
                let blockX = 0;
                let blockY = 0;
                let blockZ = 0;
                let face = 0;

                if (isV2168 || isLegacyBlockActionWithPos(action)) {
                    blockX = r.varInt();
                    blockY = r.varInt();
                    blockZ = r.varInt();
                    face = r.varInt();
                }
                this.blockActions.push({ action, blockX, blockY, blockZ, face });
            }
        } else {
            this.blockActions = null;
        }

        if (isV2168) {
            this.vehicleRotation = readOptionalPresence(r, isV2193) ? [r.f32le(), r.f32le()] : null;
            this.clientPredictedVehicle = readOptionalPresence(r, isV2193) ? r.varInt64() : null;
        } else if (this.inputFlags.has(INPUT_FLAG_CLIENT_PREDICTED_VEHICLE)) {
            this.vehicleRotation = [r.f32le(), r.f32le()];
            this.clientPredictedVehicle = r.varInt64();
        } else {
            this.vehicleRotation = null;
            this.clientPredictedVehicle = null;
        }

        this.analogueMoveX = r.f32le();
        this.analogueMoveY = r.f32le();
        this.cameraOrientation = [r.f32le(), r.f32le(), r.f32le()];
        this.rawMoveX = r.f32le();
        this.rawMoveY = r.f32le();

        this.rest = r.remaining > 0 ? r.bytes(r.remaining) : Buffer.alloc(0);
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2193 = protocol >= ProtocolVersions.Protocol1_26_50;
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        const isV1001 = protocol >= ProtocolVersions.Protocol1_26_30;

        w.f32le(this.rotX);
        w.f32le(this.rotY);
        w.f32le(this.posX);
        w.f32le(this.posY);
        w.f32le(this.posZ);
        w.f32le(this.motionX);
        w.f32le(this.motionY);
        w.f32le(this.rotZ);

        const effectiveFlags = new Set(this.inputFlags);
        if (this.itemUse) effectiveFlags.add(INPUT_FLAG_PERFORM_ITEM_INTERACTION);
        else effectiveFlags.delete(INPUT_FLAG_PERFORM_ITEM_INTERACTION);

        if (this.itemStackRequest) effectiveFlags.add(INPUT_FLAG_PERFORM_ITEM_STACK_REQUEST);
        else effectiveFlags.delete(INPUT_FLAG_PERFORM_ITEM_STACK_REQUEST);

        if (this.blockActions) effectiveFlags.add(INPUT_FLAG_PERFORM_BLOCK_ACTIONS);
        else effectiveFlags.delete(INPUT_FLAG_PERFORM_BLOCK_ACTIONS);

        if (this.vehicleRotation !== null || this.clientPredictedVehicle !== null) {
            effectiveFlags.add(INPUT_FLAG_CLIENT_PREDICTED_VEHICLE);
        } else {
            effectiveFlags.delete(INPUT_FLAG_CLIENT_PREDICTED_VEHICLE);
        }

        if (isV2193) {
            const validIds = [...effectiveFlags].filter((id) => id >= 0 && id <= 65);
            w.varUInt(validIds.length);
            for (const id of validIds) w.varInt(id);
        } else if (isV2168) {
            w.bool(this.inputFlagsPresent);
            if (this.inputFlagsPresent) {
                const validIds = [...effectiveFlags].filter((id) => id >= 0 && id <= 65);
                w.varUInt(validIds.length);
                for (const id of validIds) w.varInt(id);
            }
        } else {
            let bits = 0n;
            for (const id of effectiveFlags) {
                if (id >= 0 && id !== 65) {
                    bits |= 1n << BigInt(id);
                }
            }
            w.varUInt64(bits);
        }

        w.varUInt(this.inputMode);
        w.varUInt(this.playMode);
        if (isV2168) w.varInt(this.interactionModel);
        else w.varUInt(this.interactionModel);

        w.f32le(this.interactRotX);
        w.f32le(this.interactRotY);
        w.varUInt64(this.tick);
        w.f32le(this.deltaX);
        w.f32le(this.deltaY);
        w.f32le(this.deltaZ);

        if (isV2168) {
            writeOptionalPresence(w, this.itemUse !== null, isV2193);
            if (this.itemUse) this.writeItemUse(w, this.itemUse, protocol, isV2193, true, true);

            writeOptionalPresence(w, this.itemStackRequest !== null, isV2193);
            if (this.itemStackRequest) {
                writeStackRequestEntry(w, this.itemStackRequest, protocol);
            }

            writeOptionalPresence(w, this.blockActions !== null, isV2193);
            if (this.blockActions) {
                w.varUInt(this.blockActions.length);
                for (const act of this.blockActions) {
                    w.varInt(act.action);
                    w.varInt(act.blockX);
                    w.varInt(act.blockY);
                    w.varInt(act.blockZ);
                    w.varInt(act.face);
                }
            }

            writeOptionalPresence(w, this.vehicleRotation !== null, isV2193);
            if (this.vehicleRotation) {
                w.f32le(this.vehicleRotation[0]);
                w.f32le(this.vehicleRotation[1]);
            }

            writeOptionalPresence(w, this.clientPredictedVehicle !== null, isV2193);
            if (this.clientPredictedVehicle !== null) {
                w.varInt64(this.clientPredictedVehicle);
            }
        } else {
            if (this.itemUse) {
                this.writeItemUse(w, this.itemUse, protocol, false, false, isV1001);
            }

            if (this.itemStackRequest) {
                writeStackRequestEntry(w, this.itemStackRequest, protocol);
            }

            if (this.blockActions) {
                w.varInt(this.blockActions.length);
                for (const act of this.blockActions) {
                    w.varInt(act.action);
                    if (isLegacyBlockActionWithPos(act.action)) {
                        w.varInt(act.blockX);
                        w.varInt(act.blockY);
                        w.varInt(act.blockZ);
                        w.varInt(act.face);
                    }
                }
            }

            if (effectiveFlags.has(INPUT_FLAG_CLIENT_PREDICTED_VEHICLE)) {
                const rot = this.vehicleRotation;
                w.f32le(rot ? rot[0] : 0);
                w.f32le(rot ? rot[1] : 0);
                w.varInt64(this.clientPredictedVehicle ?? 0n);
            }
        }

        w.f32le(this.analogueMoveX);
        w.f32le(this.analogueMoveY);
        w.f32le(this.cameraOrientation[0]);
        w.f32le(this.cameraOrientation[1]);
        w.f32le(this.cameraOrientation[2]);
        w.f32le(this.rawMoveX);
        w.f32le(this.rawMoveY);

        if (this.rest.length > 0) {
            w.bytes(this.rest);
        }
    }

    private readItemUse(
        r: BinaryReader,
        protocol: number,
        isV2193: boolean,
        isV2168: boolean,
        isV1001: boolean,
    ): AuthItemUseTransaction {
        const legacyRequestId = r.varInt();
        const legacySlots: { containerId: number; slots: Buffer }[] = [];

        if (isV2168) {
            if (r.bool()) {
                const count = r.varUInt();
                for (let i = 0; i !== count; i++) {
                    const containerId = r.u8();
                    const slotsLen = r.varUInt();
                    legacySlots.push({
                        containerId,
                        slots: slotsLen > 0 ? r.bytes(slotsLen) : Buffer.alloc(0),
                    });
                }
            }
        } else if (legacyRequestId < -1 && (legacyRequestId & 1) === 0) {
            const count = r.varUInt();
            for (let i = 0; i !== count; i++) {
                const containerId = r.u8();
                const slotsLen = r.varUInt();
                legacySlots.push({
                    containerId,
                    slots: slotsLen > 0 ? r.bytes(slotsLen) : Buffer.alloc(0),
                });
            }
        }

        let actionsCount = 0;
        if (isV2193) {
            actionsCount = r.varUInt();
        } else if (isV2168) {
            if (readOptionalPresence(r, false)) {
                actionsCount = r.varUInt();
            }
        } else {
            actionsCount = r.varUInt();
        }
        if (actionsCount > 0) {
            throw new Error(`PlayerAuthInput ItemUse with ${actionsCount} actions not implemented`);
        }

        const actionType = isV2168 ? r.varInt() : r.varUInt();
        const triggerType = isV2168 ? r.u8() : r.varUInt();
        const blockX = r.varInt();
        const blockY = protocol >= ProtocolVersions.Protocol1_26_10 ? r.varInt() : r.varUInt();
        const blockZ = r.varInt();
        const blockFace = isV2168 ? r.u8() : r.varInt();
        const hotbarSlot = r.varInt();
        const hand = isV2193 ? r.u8() : 0;
        const itemInHand = isV1001 ? readItemNew(r, protocol) : readItemOld(r);
        const playerPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
        const clickPos: [number, number, number] = [r.f32le(), r.f32le(), r.f32le()];
        let blockRuntimeId = r.varUInt();
        const clientInteractPrediction = isV1001 ? r.u8() : r.varUInt();

        if (protocol < ProtocolVersions.Latest) {
            itemInHand.blockRuntimeId = mapBlockIdToLatest(itemInHand.blockRuntimeId, protocol);
            blockRuntimeId = mapBlockIdToLatest(blockRuntimeId, protocol);
        }

        const clientCooldownState = protocol >= ProtocolVersions.Protocol1_26_10 ? r.u8() : 0;

        return {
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
            hand,
            itemInHand,
            playerPos,
            clickPos,
            blockRuntimeId,
            clientInteractPrediction,
            clientCooldownState,
        };
    }

    private writeItemUse(
        w: BinaryWriter,
        u: AuthItemUseTransaction,
        protocol: number,
        isV2193: boolean,
        isV2168: boolean,
        isV1001: boolean,
    ): void {
        w.varInt(u.legacyRequestId);

        if (isV2168) {
            const hasSlots = u.legacySlots.length > 0;
            w.bool(hasSlots);
            if (hasSlots) {
                w.varUInt(u.legacySlots.length);
                for (const s of u.legacySlots) {
                    w.u8(s.containerId);
                    w.varUInt(s.slots.length);
                    if (s.slots.length > 0) w.bytes(s.slots);
                }
            }
            if (isV2193) {
                w.varUInt(0);
            } else {
                writeOptionalPresence(w, true, false);
                w.varUInt(0);
            }
        } else if (u.legacyRequestId < -1 && (u.legacyRequestId & 1) === 0) {
            w.varUInt(u.legacySlots.length);
            for (const s of u.legacySlots) {
                w.u8(s.containerId);
                w.varUInt(s.slots.length);
                if (s.slots.length > 0) w.bytes(s.slots);
            }
            w.varUInt(u.actionsCount);
        } else {
            w.varUInt(u.actionsCount);
        }

        if (isV2168) w.varInt(u.actionType);
        else w.varUInt(u.actionType);

        if (isV2168) w.u8(u.triggerType);
        else w.varUInt(u.triggerType);

        w.varInt(u.blockX);
        if (protocol >= ProtocolVersions.Protocol1_26_10) w.varInt(u.blockY);
        else w.varUInt(u.blockY);
        w.varInt(u.blockZ);

        if (isV2168) w.u8(u.blockFace);
        else w.varInt(u.blockFace);

        w.varInt(u.hotbarSlot);
        if (isV2193) w.u8(u.hand);
        if (isV1001) writeItemNew(w, u.itemInHand, protocol);
        else writeItemOld(w, u.itemInHand, protocol);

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
    }
}

registerPacket(PacketIds.PlayerAuthInput, PlayerAuthInputPacket);
