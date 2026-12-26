import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import {
    type ItemInstance,
    readItemOld,
    writeItemOld,
} from '../codec/item-codec.js';

type ItemDescriptor =
    | { kind: 'invalid' }
    | { kind: 'default'; networkId: number; metadata: number }
    | { kind: 'name'; name: string; metadata: number }
    | { kind: 'molang'; expression: string; version: number }
    | { kind: 'item_tag'; tag: string }
    | { kind: 'deferred'; name: string; metadata: number }
    | { kind: 'complex_alias'; name: string };

interface ItemDescriptorCount {
    descriptor: ItemDescriptor;
    count: number;
}

interface RecipeUnlockRequirement {
    context: number;
    ingredients: ItemDescriptorCount[];
}

interface ShapelessRecipe {
    recipeId: string;
    input: ItemDescriptorCount[];
    output: ItemInstance[];
    uuid: Buffer;
    block: string;
    priority: number;
    unlockRequirement: RecipeUnlockRequirement;
    recipeNetworkId: number;
}

interface ShapedRecipe {
    recipeId: string;
    width: number;
    height: number;
    input: ItemDescriptorCount[];
    output: ItemInstance[];
    uuid: Buffer;
    block: string;
    priority: number;
    assumeSymmetry: boolean;
    unlockRequirement: RecipeUnlockRequirement;
    recipeNetworkId: number;
}

interface MultiRecipe {
    uuid: Buffer;
    recipeNetworkId: number;
}

interface SmithingTransformRecipe {
    recipeId: string;
    template: ItemDescriptorCount;
    base: ItemDescriptorCount;
    addition: ItemDescriptorCount;
    result: ItemInstance;
    block: string;
    recipeNetworkId: number;
}

interface SmithingTrimRecipe {
    recipeId: string;
    template: ItemDescriptorCount;
    base: ItemDescriptorCount;
    addition: ItemDescriptorCount;
    block: string;
    recipeNetworkId: number;
}

interface PotionRecipe {
    inputPotionId: number;
    inputPotionMetadata: number;
    reagentItemId: number;
    reagentItemMetadata: number;
    outputPotionId: number;
    outputPotionMetadata: number;
}

interface PotionContainerChangeRecipe {
    inputItemId: number;
    reagentItemId: number;
    outputItemId: number;
}

interface MaterialReducer {
    inputItemId: number;
    inputItemMetadata: number;
    outputs: { itemId: number; count: number }[];
}

function readDescriptorCount(r: BinaryReader, isV2168: boolean): ItemDescriptorCount {
    let descriptor: ItemDescriptor;

    if (isV2168) {
        const variant = r.varUInt();
        if (variant === 0) {
            r.varInt();
            descriptor = { kind: 'invalid' };
        } else {
            const typeName = r.string();
            switch (typeName) {
                case 'name':
                    descriptor = { kind: 'name', name: r.string(), metadata: r.varInt() };
                    break;
                case 'molang':
                    descriptor = { kind: 'molang', expression: r.string(), version: r.i16le() };
                    break;
                case 'item_tag':
                    descriptor = { kind: 'item_tag', tag: r.string() };
                    r.varInt();
                    break;
                default:
                    throw new Error(`CraftingData v2168: unknown descriptor '${typeName}'`);
            }
        }
    } else {
        const id = r.u8();
        switch (id) {
            case 0:
                descriptor = { kind: 'invalid' };
                break;
            case 1: {
                const netId = r.i16le();
                const meta = netId !== 0 ? r.i16le() : 0;
                descriptor = { kind: 'default', networkId: netId, metadata: meta };
                break;
            }
            case 2:
                descriptor = { kind: 'molang', expression: r.string(), version: r.u8() };
                break;
            case 3:
                descriptor = { kind: 'item_tag', tag: r.string() };
                break;
            case 4:
                descriptor = { kind: 'deferred', name: r.string(), metadata: r.i16le() };
                break;
            case 5:
                descriptor = { kind: 'complex_alias', name: r.string() };
                break;
            default:
                throw new Error(`CraftingData: unknown descriptor id ${id}`);
        }
    }

    const count = r.varInt();
    return { descriptor, count };
}

function writeDescriptorCount(w: BinaryWriter, dc: ItemDescriptorCount, isV2168: boolean): void {
    const d = dc.descriptor;

    if (isV2168) {
        if (d.kind === 'invalid') {
            w.varUInt(0);
            w.varInt(32767);
        } else if (d.kind === 'molang') {
            w.varUInt(1);
            w.string('molang');
            w.string(d.expression);
            w.i16le(d.version);
        } else if (d.kind === 'item_tag') {
            w.varUInt(1);
            w.string('item_tag');
            w.string(d.tag);
            w.varInt(32767);
        } else {
            const name = 'name' in d ? d.name : 'minecraft:air';
            const meta = 'metadata' in d ? d.metadata : 0;
            w.varUInt(1);
            w.string('name');
            w.string(name);
            w.varInt(meta);
        }
    } else {
        switch (d.kind) {
            case 'invalid':
                w.u8(0);
                break;
            case 'default':
                w.u8(1);
                w.i16le(d.networkId);
                if (d.networkId !== 0) w.i16le(d.metadata);
                break;
            case 'molang':
                w.u8(2);
                w.string(d.expression);
                w.u8(d.version);
                break;
            case 'item_tag':
                w.u8(3);
                w.string(d.tag);
                break;
            case 'name':
            case 'deferred':
                w.u8(4);
                w.string(d.name);
                w.i16le(d.metadata);
                break;
            case 'complex_alias':
                w.u8(5);
                w.string(d.name);
                break;
        }
    }

    w.varInt(dc.count);
}

function readRecipeItem(r: BinaryReader, isV2168: boolean): ItemInstance {
    const networkId = r.varInt();
    if (!isV2168 && networkId === 0) {
        return { networkId: 0, count: 0, metadataValue: 0, hasNetId: false, stackNetworkId: 0, blockRuntimeId: 0, extraData: Buffer.alloc(0) };
    }
    const count = r.u16le();
    const metadataValue = r.varUInt();
    const blockRuntimeId = r.varInt();
    const extraLen = r.varUInt();
    const extraData = extraLen > 0 ? r.bytes(extraLen) : Buffer.alloc(0);
    return { networkId, count, metadataValue, hasNetId: false, stackNetworkId: 0, blockRuntimeId, extraData };
}

function writeRecipeItem(w: BinaryWriter, item: ItemInstance, isV2168: boolean): void {
    w.varInt(item.networkId);
    if (!isV2168 && item.networkId === 0) return;
    w.u16le(item.count);
    w.varUInt(item.metadataValue);
    w.varInt(item.blockRuntimeId);
    w.varUInt(item.extraData.length);
    if (item.extraData.length > 0) w.bytes(item.extraData);
}

function readUnlockReq(r: BinaryReader, isV2168: boolean): RecipeUnlockRequirement {
    if (isV2168) {
        if (!r.bool()) return { context: 1, ingredients: [] };
        const context = r.varInt();
        const hasIngredients = r.bool();
        const ingredients: ItemDescriptorCount[] = [];
        if (hasIngredients) {
            const count = r.varUInt();
            for (let i = 0; i < count; i++) ingredients.push(readDescriptorCount(r, true));
        }
        return { context, ingredients };
    } else {
        const context = r.u8();
        const ingredients: ItemDescriptorCount[] = [];
        if (context === 0) {
            const count = r.varUInt();
            for (let i = 0; i < count; i++) ingredients.push(readDescriptorCount(r, false));
        }
        return { context, ingredients };
    }
}

function writeUnlockReq(w: BinaryWriter, req: RecipeUnlockRequirement, isV2168: boolean): void {
    if (isV2168) {
        w.bool(true);
        w.varInt(req.context);
        const present = req.context === 0;
        w.bool(present);
        if (present) {
            w.varUInt(req.ingredients.length);
            for (const ing of req.ingredients) writeDescriptorCount(w, ing, true);
        }
    } else {
        w.u8(req.context);
        if (req.context === 0) {
            w.varUInt(req.ingredients.length);
            for (const ing of req.ingredients) writeDescriptorCount(w, ing, false);
        }
    }
}

function readShapeless(r: BinaryReader, isV2168: boolean): ShapelessRecipe {
    const recipeId = r.string();
    const inCount = r.varUInt();
    const input = Array.from({ length: inCount }, () => readDescriptorCount(r, isV2168));
    const outCount = r.varUInt();
    const output = Array.from({ length: outCount }, () => readRecipeItem(r, isV2168));
    const uuid = r.bytes(16);
    const block = r.string();
    const priority = r.varInt();
    const unlockRequirement = readUnlockReq(r, isV2168);
    const recipeNetworkId = r.varUInt();
    return { recipeId, input, output, uuid, block, priority, unlockRequirement, recipeNetworkId };
}

function writeShapeless(w: BinaryWriter, rec: ShapelessRecipe, isV2168: boolean): void {
    w.string(rec.recipeId);
    w.varUInt(rec.input.length);
    for (const i of rec.input) writeDescriptorCount(w, i, isV2168);
    w.varUInt(rec.output.length);
    for (const o of rec.output) writeRecipeItem(w, o, isV2168);
    w.bytes(rec.uuid);
    w.string(rec.block);
    w.varInt(rec.priority);
    writeUnlockReq(w, rec.unlockRequirement, isV2168);
    w.varUInt(rec.recipeNetworkId);
}

function readShaped(r: BinaryReader, isV2168: boolean): ShapedRecipe {
    const recipeId = r.string();
    const width = r.varInt();
    const height = r.varInt();
    const inCount = isV2168 ? r.varUInt() : width * height;
    const input = Array.from({ length: inCount }, () => readDescriptorCount(r, isV2168));
    const outCount = r.varUInt();
    const output = Array.from({ length: outCount }, () => readRecipeItem(r, isV2168));
    const uuid = r.bytes(16);
    const block = r.string();
    const priority = r.varInt();
    const assumeSymmetry = r.bool();
    const unlockRequirement = readUnlockReq(r, isV2168);
    const recipeNetworkId = r.varUInt();
    return { recipeId, width, height, input, output, uuid, block, priority, assumeSymmetry, unlockRequirement, recipeNetworkId };
}

function writeShaped(w: BinaryWriter, rec: ShapedRecipe, isV2168: boolean): void {
    w.string(rec.recipeId);
    w.varInt(rec.width);
    w.varInt(rec.height);
    if (isV2168) w.varUInt(rec.input.length);
    for (const i of rec.input) writeDescriptorCount(w, i, isV2168);
    w.varUInt(rec.output.length);
    for (const o of rec.output) writeRecipeItem(w, o, isV2168);
    w.bytes(rec.uuid);
    w.string(rec.block);
    w.varInt(rec.priority);
    w.bool(rec.assumeSymmetry);
    writeUnlockReq(w, rec.unlockRequirement, isV2168);
    w.varUInt(rec.recipeNetworkId);
}

export class CraftingDataPacket implements Packet {
    readonly pid = PacketIds.CraftingData;

    shaped: ShapedRecipe[] = [];
    shapeless: ShapelessRecipe[] = [];
    multi: MultiRecipe[] = [];
    shulkerBox: ShapelessRecipe[] = [];
    shapelessChemistry: ShapelessRecipe[] = [];
    shapedChemistry: ShapedRecipe[] = [];
    smithingTransform: SmithingTransformRecipe[] = [];
    smithingTrim: SmithingTrimRecipe[] = [];

    potionRecipes: PotionRecipe[] = [];
    potionContainerChangeRecipes: PotionContainerChangeRecipe[] = [];
    materialReducers: MaterialReducer[] = [];
    clearRecipes = false;

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        this.shaped = [];
        this.shapeless = [];
        this.multi = [];
        this.shulkerBox = [];
        this.shapelessChemistry = [];
        this.shapedChemistry = [];
        this.smithingTransform = [];
        this.smithingTrim = [];

        if (isV2168) {
            this.shaped = Array.from({ length: r.varUInt() }, () => readShaped(r, true));
            this.shapeless = Array.from({ length: r.varUInt() }, () => readShapeless(r, true));
            this.multi = Array.from({ length: r.varUInt() }, () => ({ uuid: r.bytes(16), recipeNetworkId: r.varUInt() }));
            this.shulkerBox = Array.from({ length: r.varUInt() }, () => readShapeless(r, true));
            this.shapelessChemistry = Array.from({ length: r.varUInt() }, () => readShapeless(r, true));
            this.shapedChemistry = Array.from({ length: r.varUInt() }, () => readShaped(r, true));
            this.smithingTransform = Array.from({ length: r.varUInt() }, () => ({
                recipeId: r.string(),
                template: readDescriptorCount(r, true),
                base: readDescriptorCount(r, true),
                addition: readDescriptorCount(r, true),
                result: readRecipeItem(r, true),
                block: r.string(),
                recipeNetworkId: r.varUInt(),
            }));
            this.smithingTrim = Array.from({ length: r.varUInt() }, () => ({
                recipeId: r.string(),
                template: readDescriptorCount(r, true),
                base: readDescriptorCount(r, true),
                addition: readDescriptorCount(r, true),
                block: r.string(),
                recipeNetworkId: r.varUInt(),
            }));
        } else {
            const count = r.varUInt();
            for (let i = 0; i < count; i++) {
                const type = r.varInt();
                switch (type) {
                    case 0: this.shapeless.push(readShapeless(r, false)); break;
                    case 1: this.shaped.push(readShaped(r, false)); break;
                    case 4: this.multi.push({ uuid: r.bytes(16), recipeNetworkId: r.varUInt() }); break;
                    case 5: this.shulkerBox.push(readShapeless(r, false)); break;
                    case 6: this.shapelessChemistry.push(readShapeless(r, false)); break;
                    case 7: this.shapedChemistry.push(readShaped(r, false)); break;
                    case 8:
                        this.smithingTransform.push({
                            recipeId: r.string(),
                            template: readDescriptorCount(r, false),
                            base: readDescriptorCount(r, false),
                            addition: readDescriptorCount(r, false),
                            result: readRecipeItem(r, false),
                            block: r.string(),
                            recipeNetworkId: r.varUInt(),
                        });
                        break;
                    case 9:
                        this.smithingTrim.push({
                            recipeId: r.string(),
                            template: readDescriptorCount(r, false),
                            base: readDescriptorCount(r, false),
                            addition: readDescriptorCount(r, false),
                            block: r.string(),
                            recipeNetworkId: r.varUInt(),
                        });
                        break;
                    default:
                        throw new Error(`CraftingData: unknown recipe type ${type}`);
                }
            }
        }

        const potCount = r.varUInt();
        this.potionRecipes = Array.from({ length: potCount }, () => ({
            inputPotionId: r.varInt(),
            inputPotionMetadata: r.varInt(),
            reagentItemId: r.varInt(),
            reagentItemMetadata: r.varInt(),
            outputPotionId: r.varInt(),
            outputPotionMetadata: r.varInt(),
        }));

        const potChangeCount = r.varUInt();
        this.potionContainerChangeRecipes = Array.from({ length: potChangeCount }, () => ({
            inputItemId: r.varInt(),
            reagentItemId: r.varInt(),
            outputItemId: r.varInt(),
        }));

        const matCount = r.varUInt();
        this.materialReducers = Array.from({ length: matCount }, () => {
            const raw = r.varInt();
            const inputItemId = raw >> 16;
            const inputItemMetadata = raw & 0x7fff;
            const outLen = r.varUInt();
            const outputs = Array.from({ length: outLen }, () => ({
                itemId: r.varInt(),
                count: r.varInt(),
            }));
            return { inputItemId, inputItemMetadata, outputs };
        });

        this.clearRecipes = r.bool();
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        if (isV2168) {
            w.varUInt(this.shaped.length);
            for (const x of this.shaped) writeShaped(w, x, true);

            w.varUInt(this.shapeless.length);
            for (const x of this.shapeless) writeShapeless(w, x, true);

            w.varUInt(this.multi.length);
            for (const x of this.multi) { w.bytes(x.uuid); w.varUInt(x.recipeNetworkId); }

            w.varUInt(this.shulkerBox.length);
            for (const x of this.shulkerBox) writeShapeless(w, x, true);

            w.varUInt(this.shapelessChemistry.length);
            for (const x of this.shapelessChemistry) writeShapeless(w, x, true);

            w.varUInt(this.shapedChemistry.length);
            for (const x of this.shapedChemistry) writeShaped(w, x, true);

            w.varUInt(this.smithingTransform.length);
            for (const x of this.smithingTransform) {
                w.string(x.recipeId);
                writeDescriptorCount(w, x.template, true);
                writeDescriptorCount(w, x.base, true);
                writeDescriptorCount(w, x.addition, true);
                writeRecipeItem(w, x.result, true);
                w.string(x.block);
                w.varUInt(x.recipeNetworkId);
            }

            w.varUInt(this.smithingTrim.length);
            for (const x of this.smithingTrim) {
                w.string(x.recipeId);
                writeDescriptorCount(w, x.template, true);
                writeDescriptorCount(w, x.base, true);
                writeDescriptorCount(w, x.addition, true);
                w.string(x.block);
                w.varUInt(x.recipeNetworkId);
            }
        } else {
            const total =
                this.shapeless.length +
                this.shaped.length +
                this.multi.length +
                this.shulkerBox.length +
                this.shapelessChemistry.length +
                this.shapedChemistry.length +
                this.smithingTransform.length +
                this.smithingTrim.length;

            w.varUInt(total);
            for (const x of this.shapeless) { w.varInt(0); writeShapeless(w, x, false); }
            for (const x of this.shaped) { w.varInt(1); writeShaped(w, x, false); }
            for (const x of this.multi) { w.varInt(4); w.bytes(x.uuid); w.varUInt(x.recipeNetworkId); }
            for (const x of this.shulkerBox) { w.varInt(5); writeShapeless(w, x, false); }
            for (const x of this.shapelessChemistry) { w.varInt(6); writeShapeless(w, x, false); }
            for (const x of this.shapedChemistry) { w.varInt(7); writeShaped(w, x, false); }
            for (const x of this.smithingTransform) {
                w.varInt(8);
                w.string(x.recipeId);
                writeDescriptorCount(w, x.template, false);
                writeDescriptorCount(w, x.base, false);
                writeDescriptorCount(w, x.addition, false);
                writeRecipeItem(w, x.result, false);
                w.string(x.block);
                w.varUInt(x.recipeNetworkId);
            }
            for (const x of this.smithingTrim) {
                w.varInt(9);
                w.string(x.recipeId);
                writeDescriptorCount(w, x.template, false);
                writeDescriptorCount(w, x.base, false);
                writeDescriptorCount(w, x.addition, false);
                w.string(x.block);
                w.varUInt(x.recipeNetworkId);
            }
        }

        w.varUInt(this.potionRecipes.length);
        for (const p of this.potionRecipes) {
            w.varInt(p.inputPotionId);
            w.varInt(p.inputPotionMetadata);
            w.varInt(p.reagentItemId);
            w.varInt(p.reagentItemMetadata);
            w.varInt(p.outputPotionId);
            w.varInt(p.outputPotionMetadata);
        }

        w.varUInt(this.potionContainerChangeRecipes.length);
        for (const p of this.potionContainerChangeRecipes) {
            w.varInt(p.inputItemId);
            w.varInt(p.reagentItemId);
            w.varInt(p.outputItemId);
        }

        w.varUInt(this.materialReducers.length);
        for (const m of this.materialReducers) {
            w.varInt((m.inputItemId << 16) | (m.inputItemMetadata & 0x7fff));
            w.varUInt(m.outputs.length);
            for (const o of m.outputs) {
                w.varInt(o.itemId);
                w.varInt(o.count);
            }
        }

        w.bool(this.clearRecipes);
    }
}

registerPacket(PacketIds.CraftingData, CraftingDataPacket);
