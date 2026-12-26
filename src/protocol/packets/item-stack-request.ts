import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

interface SlotInfo {
    containerId: number;
    dynamicId: number | null;
    slot: number;
    stackNetworkId: number;
}

interface StackResultItem {
    networkId: number;
    identifier: string;
    count: number;
    metadataValue: number;
    blockRuntimeId: number;
    extraData: Buffer;
}

export interface StackRequestEntry {
    requestId: number;
    actions: StackAction[];
    filterStrings: string[];
    filterCause: number;
}

export function readStackRequestEntry(r: BinaryReader, protocol: number): StackRequestEntry {
    const requestId = r.varInt();
    const actCount = r.varUInt();
    const actions: StackAction[] = [];
    for (let a = 0; a < actCount; a++) {
        actions.push(readAction(r, protocol));
    }
    const strCount = r.varUInt();
    const filterStrings: string[] = [];
    for (let s = 0; s < strCount; s++) {
        filterStrings.push(r.string());
    }
    const filterCause = r.i32le();
    return { requestId, actions, filterStrings, filterCause };
}

export function writeStackRequestEntry(w: BinaryWriter, req: StackRequestEntry, protocol: number): void {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;
    w.varInt(req.requestId);
    const outActions = req.actions.filter((act) => {
        if (isV2168 && act.id === 19) return false;
        if (!isV2225 && act.id === 20) return false;
        return true;
    });

    w.varUInt(outActions.length);
    for (const act of outActions) {
        writeAction(w, act, protocol);
    }
    w.varUInt(req.filterStrings.length);
    for (const str of req.filterStrings) {
        w.string(str);
    }
    w.i32le(req.filterCause);
}

type StackAction =

    | { id: 0 | 1; count: number; src: SlotInfo; dst: SlotInfo } // Take, Place
    | { id: 2; src: SlotInfo; dst: SlotInfo } // Swap
    | { id: 3; count: number; src: SlotInfo; randomly: boolean } // Drop
    | { id: 4; count: number; src: SlotInfo } // Destroy
    | { id: 5; count: number; src: SlotInfo } // Consume
    | { id: 6; resultsSlot: number } // Create
    | { id: 9 } // LabTableCombine
    | { id: 10; primaryEffect: number; secondaryEffect: number } // BeaconPayment
    | { id: 11; hotbarSlot: number; predictedDurability: number; stackNetworkId: number } // MineBlock
    | { id: 12; recipeNetworkId: number; numberOfCrafts: number } // CraftRecipe
    | { id: 13; recipeNetworkId: number; numberOfCrafts: number; rawTail: Buffer } // AutoCraftRecipe
    | { id: 14; creativeItemNetworkId: number; numberOfCrafts: number } // CraftCreative
    | { id: 15; recipeNetworkId: number; filteredStringIndex: number } // CraftRecipeOptional
    | { id: 16; recipeNetworkId: number; numberOfCrafts: number; cost: number } // CraftGrindstone
    | { id: 17; patternId: string; recipeNetworkId: number; numberOfCrafts: number; cost: number } // CraftLoom
    | { id: 18 } // CraftNonImplemented
    | { id: 19; results: StackResultItem[]; timesCrafted: number } // CraftResultsDeprecated
    | { id: 20; recipeNetworkId: number; numberOfCrafts: number }; // CraftDiscPress (v2225+)

function readSlotInfo(r: BinaryReader, isV2168: boolean): SlotInfo {
    const containerId = r.u8();
    const dynamicId = r.bool() ? r.u32le() : null;
    const slot = r.u8();
    const stackNetworkId = isV2168 ? r.i32le() : r.varInt();
    return { containerId, dynamicId, slot, stackNetworkId };
}

function readCraftResults(r: BinaryReader, isV2168: boolean): { results: StackResultItem[]; timesCrafted: number } {
    const count = r.varUInt();
    const results: StackResultItem[] = [];

    for (let i = 0; i < count; i++) {
        if (isV2168) {
            const variant = r.varUInt();
            r.u8();
            const identifier = variant === 1 ? r.string() : '';
            const metadataValue = variant === 1 ? r.varInt() : 0;
            const itemCount = r.i16le();
            const blockRuntimeId = r.varUInt();
            const extraLen = r.varUInt();
            const extraData = extraLen > 0 ? r.bytes(extraLen) : Buffer.alloc(0);
            results.push({ networkId: 0, identifier, count: itemCount, metadataValue, blockRuntimeId, extraData });
        } else {
            const networkId = r.varInt();
            if (networkId === 0) {
                results.push({ networkId: 0, identifier: '', count: 0, metadataValue: 0, blockRuntimeId: 0, extraData: Buffer.alloc(0) });
                continue;
            }
            const itemCount = r.u16le();
            const metadataValue = r.varUInt();
            const blockRuntimeId = r.varInt();
            const extraLen = r.varUInt();
            const extraData = extraLen > 0 ? r.bytes(extraLen) : Buffer.alloc(0);
            results.push({ networkId, identifier: '', count: itemCount, metadataValue, blockRuntimeId, extraData });
        }
    }

    const timesCrafted = r.u8();
    return { results, timesCrafted };
}

function writeCraftResults(w: BinaryWriter, results: StackResultItem[], timesCrafted: number, isV2168: boolean): void {
    w.varUInt(results.length);

    for (const it of results) {
        if (isV2168) {
            const hasId = it.identifier.length > 0;
            w.varUInt(hasId ? 1 : 0);
            w.u8(hasId ? 1 : 0);
            if (hasId) {
                w.string(it.identifier);
                w.varInt(it.metadataValue);
            }
            w.i16le(it.count);
            w.varUInt(it.blockRuntimeId);
            w.varUInt(it.extraData.length);
            if (it.extraData.length > 0) w.bytes(it.extraData);
        } else {
            w.varInt(it.networkId);
            if (it.networkId === 0) continue;
            w.u16le(it.count);
            w.varUInt(it.metadataValue);
            w.varInt(it.blockRuntimeId);
            w.varUInt(it.extraData.length);
            if (it.extraData.length > 0) w.bytes(it.extraData);
        }
    }

    w.u8(timesCrafted);
}
function writeSlotInfo(w: BinaryWriter, s: SlotInfo, isV2168: boolean): void {
    w.u8(s.containerId);
    if (s.dynamicId !== null) {
        w.bool(true);
        w.u32le(s.dynamicId);
    } else {
        w.bool(false);
    }
    w.u8(s.slot);
    if (isV2168) w.i32le(s.stackNetworkId);
    else w.varInt(s.stackNetworkId);
}

export function readAction(r: BinaryReader, protocol: number): StackAction {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;

    if (isV2168) {
        r.varUInt();
    }
    const wireId = r.u8();
    const id = isV2225
        ? (wireId === 18 ? 20 : wireId >= 19 ? wireId - 1 : wireId)
        : wireId;

    switch (id) {
        case 0:
        case 1:
            return {
                id,
                count: r.u8(),
                src: readSlotInfo(r, isV2168),
                dst: readSlotInfo(r, isV2168),
            };
        case 2:
            return {
                id: 2,
                src: readSlotInfo(r, isV2168),
                dst: readSlotInfo(r, isV2168),
            };
        case 3:
            return {
                id: 3,
                count: r.u8(),
                src: readSlotInfo(r, isV2168),
                randomly: r.bool(),
            };
        case 4:
        case 5:
            return {
                id,
                count: r.u8(),
                src: readSlotInfo(r, isV2168),
            };
        case 6:
            return { id: 6, resultsSlot: r.u8() };
        case 9:
            return { id: 9 };
        case 10:
            return { id: 10, primaryEffect: r.varInt(), secondaryEffect: r.varInt() };
        case 11:
            return {
                id: 11,
                hotbarSlot: r.varInt(),
                predictedDurability: r.varInt(),
                stackNetworkId: isV2168 ? r.i32le() : r.varInt(),
            };
        case 12:
            return {
                id: 12,
                recipeNetworkId: r.varUInt(),
                numberOfCrafts: r.u8(),
            };
        case 13: {
            const recipeNetworkId = r.varUInt();
            const numberOfCrafts = r.u8();
            if (!isV2168) r.u8();
            return {
                id: 13,
                recipeNetworkId,
                numberOfCrafts,
                rawTail: r.bytes(r.remaining),
            };
        }
        case 14:
            return {
                id: 14,
                creativeItemNetworkId: r.varUInt(),
                numberOfCrafts: r.u8(),
            };
        case 15:
            return {
                id: 15,
                recipeNetworkId: r.varUInt(),
                filteredStringIndex: r.i32le(),
            };
        case 16:
            return {
                id: 16,
                recipeNetworkId: isV2168 ? r.i32le() : r.varUInt(),
                numberOfCrafts: r.u8(),
                cost: r.varInt(),
            };
        case 17:
            if (isV2168) {
                return {
                    id: 17,
                    patternId: r.string(),
                    numberOfCrafts: r.u8(),
                    recipeNetworkId: 0,
                    cost: 0,
                };
            }
            return {
                id: 17,
                patternId: '',
                recipeNetworkId: r.varUInt(),
                numberOfCrafts: r.u8(),
                cost: r.varInt(),
            };
        case 18:
            return { id: 18 };
        case 19:
            return { id: 19, ...readCraftResults(r, isV2168) };
        case 20:
            return {
                id: 20,
                recipeNetworkId: r.varUInt(),
                numberOfCrafts: r.u8(),
            };
        default:
            throw new Error(`ItemStackRequest: unknown action id ${wireId}`);
    }
}

function writeAction(w: BinaryWriter, act: StackAction, protocol: number): void {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;

    const wireId = isV2225
        ? (act.id === 20 ? 18 : act.id >= 18 ? act.id + 1 : act.id)
        : act.id;

    if (isV2168) {
        const variant = wireId > 8 ? wireId - 2 : wireId;
        w.varUInt(variant);
    }
    w.u8(wireId);

    switch (act.id) {
        case 0:
        case 1:
            w.u8(act.count);
            writeSlotInfo(w, act.src, isV2168);
            writeSlotInfo(w, act.dst, isV2168);
            break;
        case 2:
            writeSlotInfo(w, act.src, isV2168);
            writeSlotInfo(w, act.dst, isV2168);
            break;
        case 3:
            w.u8(act.count);
            writeSlotInfo(w, act.src, isV2168);
            w.bool(act.randomly);
            break;
        case 4:
        case 5:
            w.u8(act.count);
            writeSlotInfo(w, act.src, isV2168);
            break;
        case 6:
            w.u8(act.resultsSlot);
            break;
        case 9:
            break;
        case 10:
            w.varInt(act.primaryEffect);
            w.varInt(act.secondaryEffect);
            break;
        case 11:
            w.varInt(act.hotbarSlot);
            w.varInt(act.predictedDurability);
            if (isV2168) w.i32le(act.stackNetworkId);
            else w.varInt(act.stackNetworkId);
            break;
        case 12:
            w.varUInt(act.recipeNetworkId);
            w.u8(act.numberOfCrafts);
            break;
        case 13:
            w.varUInt(act.recipeNetworkId);
            w.u8(act.numberOfCrafts);
            if (!isV2168) w.u8(act.numberOfCrafts);
            if (act.rawTail.length > 0) w.bytes(act.rawTail);
            break;
        case 14:
            w.varUInt(act.creativeItemNetworkId);
            w.u8(act.numberOfCrafts);
            break;
        case 15:
            w.varUInt(act.recipeNetworkId);
            w.i32le(act.filteredStringIndex);
            break;
        case 16:
            if (isV2168) w.i32le(act.recipeNetworkId);
            else w.varUInt(act.recipeNetworkId);
            w.u8(act.numberOfCrafts);
            w.varInt(act.cost);
            break;
        case 17:
            if (isV2168) {
                w.string(act.patternId);
                w.u8(act.numberOfCrafts);
            } else {
                w.varUInt(act.recipeNetworkId);
                w.u8(act.numberOfCrafts);
                w.varInt(act.cost);
            }
            break;
        case 18:
            break;
        case 19:
            writeCraftResults(w, act.results, act.timesCrafted, isV2168);
            break;
        case 20:
            w.varUInt(act.recipeNetworkId);
            w.u8(act.numberOfCrafts);
            break;
    }
}

export class ItemStackRequestPacket implements Packet {
    readonly pid = PacketIds.ItemStackRequest;
    requests: StackRequestEntry[] = [];

    read(r: BinaryReader, protocol: number): void {
        const count = r.varUInt();
        this.requests = [];

        for (let i = 0; i < count; i++) {
            this.requests.push(readStackRequestEntry(r, protocol));
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varUInt(this.requests.length);

        for (const req of this.requests) {
            writeStackRequestEntry(w, req, protocol);
        }
    }
}

registerPacket(PacketIds.ItemStackRequest, ItemStackRequestPacket);
