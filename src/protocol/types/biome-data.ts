import type { BinaryReader, BinaryWriter } from '../binary.js';
import { mapBlockId } from '../block-mapper.js';
import { ProtocolVersions } from '../versions.js';

export interface BiomeSurfaceSet {
    top: number;
    mid: number;
    floor: number;
    base: number;
    liquid: number;
    depth: number;
}

export interface BiomeMesaData {
    clay: number;
    hardClay: number;
    pillars: boolean;
    forest: boolean;
}

export interface BiomeCappedData {
    floors: number[];
    ceilings: number[];
    liquid: number | null;
    base: number | null;
    beach: number | null;
}

export interface FloatRange {
    min: number;
    max: number;
}

export interface NoiseBlockSpecifier {
    noise: string;
    threshold: number;
    range: FloatRange;
    block: number;
}

export interface NoiseDescriptor {
    name: string;
    firstOctave: number;
    amplitudes: number[];
}

export interface BiomeNoiseGradientData {
    nonReplaceableBlocks: number[];
    gradientBlocks: NoiseBlockSpecifier[];
    noise: NoiseDescriptor;
}

export interface BiomeSurfaceBuilder {
    materials: BiomeSurfaceSet | null;
    overworld: boolean;
    swamp: boolean;
    frozen: boolean;
    end: boolean;
    mesa: BiomeMesaData | null;
    capped: BiomeCappedData | null;
    gradient: BiomeNoiseGradientData | null;
}

export interface BiomeCoordinate {
    minValueType: number;
    minValue: number;
    maxValueType: number;
    maxValue: number;
    gridOffset: number;
    gridStepSize: number;
    distribution: number;
}

export interface BiomeConsolidatedFeature {
    coords: BiomeCoordinate[];
    order: number;
    chancePercentType: number;
    chancePercent: number;
    chanceNumerator: number;
    chanceDenominator: number;
    iterationsType: number;
    iterations: number;
    feature: number;
    identifier: number;
    pass: number;
    canUseInternal: boolean;
}

export interface BiomeMountainParameters {
    steepBlock: number;
    northSlopes: boolean;
    southSlopes: boolean;
    westSlopes: boolean;
    eastSlopes: boolean;
    topSlideEnabled: boolean;
}

export interface BiomeElementData {
    frequencyScale: number;
    lowerBound: number;
    upperBound: number;
    heightMinType: number;
    heightMin: number;
    heightMaxType: number;
    heightMax: number;
    materials: BiomeSurfaceSet;
}

export interface BiomeWeight {
    biome: number;
    weight: number;
}

export interface BiomeConditionalTransformation {
    weightedBiomes: BiomeWeight[];
    conditionJson: number;
    minPassingNeighbours: number;
}

export interface BiomeTemperatureWeight {
    temperature: number;
    weight: number;
}

export interface BiomeOverworldRules {
    hills: BiomeWeight[];
    mutate: BiomeWeight[];
    river: BiomeWeight[];
    shore: BiomeWeight[];
    preHills: BiomeConditionalTransformation[];
    postShore: BiomeConditionalTransformation[];
    climate: BiomeTemperatureWeight[];
}

export interface BiomeReplacementData {
    biome: number;
    dimension: number;
    targetBiomes: number[];
    amount: number;
    frequencyScale: number;
    replacementIndex: number;
}

export interface BiomeGenData {
    climate: [number, number, number, number] | null;
    features: BiomeConsolidatedFeature[] | null;
    mountain: BiomeMountainParameters | null;
    adjustments: BiomeElementData[] | null;
    overworldRules: BiomeOverworldRules | null;
    multiNoise: [number, number, number, number, number] | null;
    legacyRules: BiomeConditionalTransformation[] | null;
    replacements: BiomeReplacementData[] | null;
    villageType: number | null;
    surface: BiomeSurfaceBuilder | null;
    subsurface: BiomeSurfaceBuilder | null;
}

export interface BiomeRecord {
    nameIndex: number;
    biomeId: number;
    temperature: number;
    downfall: number;
    foliageSnow: number;
    depth: number;
    scale: number;
    mapWaterColour: number;
    rain: boolean;
    tags: number[] | null;
    chunkGeneration: BiomeGenData | null;
}

function readOptional<T>(r: BinaryReader, reader: () => T): T | null {
    return r.bool() ? reader() : null;
}

function writeOptional<T>(w: BinaryWriter, value: T | null, writer: (v: T) => void): void {
    if (value !== null) {
        w.bool(true);
        writer(value);
    } else {
        w.bool(false);
    }
}

function mapSignedBlock(id: number, proto: number): number {
    if (id < 0 || proto >= ProtocolVersions.Protocol1_26_30) return id;
    return mapBlockId(id, proto) | 0;
}

function mapUnsignedBlock(id: number, proto: number): number {
    if (id === 0xffffffff || proto >= ProtocolVersions.Protocol1_26_30) return id >>> 0;
    return mapBlockId(id, proto) >>> 0;
}

function readSurface(r: BinaryReader): BiomeSurfaceSet {
    return {
        top: r.i32le(),
        mid: r.i32le(),
        floor: r.i32le(),
        base: r.i32le(),
        liquid: r.i32le(),
        depth: r.i32le(),
    };
}

function writeSurface(w: BinaryWriter, s: BiomeSurfaceSet, proto: number): void {
    w.i32le(mapSignedBlock(s.top, proto));
    w.i32le(mapSignedBlock(s.mid, proto));
    w.i32le(mapSignedBlock(s.floor, proto));
    w.i32le(mapSignedBlock(s.base, proto));
    w.i32le(mapSignedBlock(s.liquid, proto));
    w.i32le(s.depth);
}

function readMesa(r: BinaryReader): BiomeMesaData {
    return {
        clay: r.u32le(),
        hardClay: r.u32le(),
        pillars: r.bool(),
        forest: r.bool(),
    };
}

function writeMesa(w: BinaryWriter, m: BiomeMesaData, proto: number): void {
    w.u32le(mapUnsignedBlock(m.clay, proto));
    w.u32le(mapUnsignedBlock(m.hardClay, proto));
    w.bool(m.pillars);
    w.bool(m.forest);
}

function readCapped(r: BinaryReader): BiomeCappedData {
    const floorCount = r.varUInt();
    const floors: number[] = [];
    for (let i = 0; i < floorCount; i++) floors.push(r.i32le());

    const ceilingCount = r.varUInt();
    const ceilings: number[] = [];
    for (let i = 0; i < ceilingCount; i++) ceilings.push(r.i32le());

    return {
        floors,
        ceilings,
        liquid: readOptional(r, () => r.u32le()),
        base: readOptional(r, () => r.u32le()),
        beach: readOptional(r, () => r.u32le()),
    };
}

function writeCapped(w: BinaryWriter, c: BiomeCappedData, proto: number): void {
    w.varUInt(c.floors.length);
    for (const id of c.floors) w.i32le(mapSignedBlock(id, proto));

    w.varUInt(c.ceilings.length);
    for (const id of c.ceilings) w.i32le(mapSignedBlock(id, proto));

    writeOptional(w, c.liquid, (v) => w.u32le(mapUnsignedBlock(v, proto)));
    writeOptional(w, c.base, (v) => w.u32le(mapUnsignedBlock(v, proto)));
    writeOptional(w, c.beach, (v) => w.u32le(mapUnsignedBlock(v, proto)));
}

function readNoiseGradient(r: BinaryReader): BiomeNoiseGradientData {
    const nonReplaceableCount = r.varUInt();
    const nonReplaceableBlocks: number[] = [];
    for (let i = 0; i < nonReplaceableCount; i++) {
        nonReplaceableBlocks.push(r.u32le());
    }

    const specCount = r.varUInt();
    const gradientBlocks: NoiseBlockSpecifier[] = [];
    for (let i = 0; i < specCount; i++) {
        gradientBlocks.push({
            noise: r.string(),
            threshold: r.f32le(),
            range: {
                min: r.f32le(),
                max: r.f32le(),
            },
            block: r.u32le(),
        });
    }

    const name = r.string();
    const firstOctave = r.i32le();
    const ampCount = r.varUInt();
    const amplitudes: number[] = [];
    for (let i = 0; i < ampCount; i++) {
        amplitudes.push(r.f32le());
    }

    return {
        nonReplaceableBlocks,
        gradientBlocks,
        noise: { name, firstOctave, amplitudes },
    };
}

function writeNoiseGradient(w: BinaryWriter, g: BiomeNoiseGradientData, proto: number): void {
    w.varUInt(g.nonReplaceableBlocks.length);
    for (const id of g.nonReplaceableBlocks) {
        w.u32le(mapUnsignedBlock(id, proto));
    }

    w.varUInt(g.gradientBlocks.length);
    for (const spec of g.gradientBlocks) {
        w.string(spec.noise);
        w.f32le(spec.threshold);
        w.f32le(spec.range.min);
        w.f32le(spec.range.max);
        w.u32le(mapUnsignedBlock(spec.block, proto));
    }

    w.string(g.noise.name);
    w.i32le(g.noise.firstOctave);
    w.varUInt(g.noise.amplitudes.length);
    for (const amp of g.noise.amplitudes) {
        w.f32le(amp);
    }
}

function readSurfaceBuilder(r: BinaryReader): BiomeSurfaceBuilder {
    return {
        materials: readOptional(r, () => readSurface(r)),
        overworld: r.bool(),
        swamp: r.bool(),
        frozen: r.bool(),
        end: r.bool(),
        mesa: readOptional(r, () => readMesa(r)),
        capped: readOptional(r, () => readCapped(r)),
        gradient: readOptional(r, () => readNoiseGradient(r)),
    };
}

function writeSurfaceBuilder(w: BinaryWriter, b: BiomeSurfaceBuilder, proto: number): void {
    writeOptional(w, b.materials, (m) => writeSurface(w, m, proto));
    w.bool(b.overworld);
    w.bool(b.swamp);
    w.bool(b.frozen);
    w.bool(b.end);
    writeOptional(w, b.mesa, (m) => writeMesa(w, m, proto));
    writeOptional(w, b.capped, (c) => writeCapped(w, c, proto));
    writeOptional(w, b.gradient, (g) => writeNoiseGradient(w, g, proto));
}

function readWeights(r: BinaryReader): BiomeWeight[] {
    const count = r.varUInt();
    const list: BiomeWeight[] = [];
    for (let i = 0; i < count; i++) {
        list.push({ biome: r.i16le(), weight: r.u32le() });
    }
    return list;
}

function writeWeights(w: BinaryWriter, list: BiomeWeight[]): void {
    w.varUInt(list.length);
    for (const item of list) {
        w.i16le(item.biome);
        w.u32le(item.weight);
    }
}

function readConditionalList(r: BinaryReader): BiomeConditionalTransformation[] {
    const count = r.varUInt();
    const list: BiomeConditionalTransformation[] = [];
    for (let i = 0; i < count; i++) {
        list.push({
            weightedBiomes: readWeights(r),
            conditionJson: r.i16le(),
            minPassingNeighbours: r.u32le(),
        });
    }
    return list;
}

function writeConditionalList(w: BinaryWriter, list: BiomeConditionalTransformation[]): void {
    w.varUInt(list.length);
    for (const item of list) {
        writeWeights(w, item.weightedBiomes);
        w.i16le(item.conditionJson);
        w.u32le(item.minPassingNeighbours);
    }
}

export function readBiomeRecord(r: BinaryReader, proto: number): BiomeRecord {
    const nameIndex = r.i16le();
    const biomeId = r.i16le();
    const temperature = r.f32le();
    const downfall = r.f32le();
    const foliageSnow = r.f32le();
    const depth = r.f32le();
    const scale = r.f32le();
    const mapWaterColour = r.i32le();
    const rain = r.bool();

    const tags = readOptional(r, () => {
        const count = r.varUInt();
        const arr: number[] = [];
        for (let i = 0; i < count; i++) arr.push(r.u16le());
        return arr;
    });

    const chunkGeneration = readOptional(r, (): BiomeGenData => {
        const climate = readOptional(r, (): [number, number, number, number] => [
            r.f32le(),
            r.f32le(),
            r.f32le(),
            r.f32le(),
        ]);

        const features = readOptional(r, () => {
            const count = r.varUInt();
            const list: BiomeConsolidatedFeature[] = [];
            for (let i = 0; i < count; i++) {
                const coordCount = r.varUInt();
                const coords: BiomeCoordinate[] = [];
                for (let j = 0; j < coordCount; j++) {
                    coords.push({
                        minValueType: r.varInt(),
                        minValue: r.i16le(),
                        maxValueType: r.varInt(),
                        maxValue: r.i16le(),
                        gridOffset: r.u32le(),
                        gridStepSize: r.u32le(),
                        distribution: r.varInt(),
                    });
                }
                list.push({
                    coords,
                    order: r.varInt(),
                    chancePercentType: r.varInt(),
                    chancePercent: r.i16le(),
                    chanceNumerator: r.i32le(),
                    chanceDenominator: r.i32le(),
                    iterationsType: r.varInt(),
                    iterations: r.i16le(),
                    feature: r.i16le(),
                    identifier: r.i16le(),
                    pass: r.i16le(),
                    canUseInternal: r.bool(),
                });
            }
            return list;
        });

        const mountain = readOptional(r, (): BiomeMountainParameters => ({
            steepBlock: r.i32le(),
            northSlopes: r.bool(),
            southSlopes: r.bool(),
            westSlopes: r.bool(),
            eastSlopes: r.bool(),
            topSlideEnabled: r.bool(),
        }));

        const adjustments = readOptional(r, () => {
            const count = r.varUInt();
            const list: BiomeElementData[] = [];
            for (let i = 0; i < count; i++) {
                list.push({
                    frequencyScale: r.f32le(),
                    lowerBound: r.f32le(),
                    upperBound: r.f32le(),
                    heightMinType: r.varInt(),
                    heightMin: r.i16le(),
                    heightMaxType: r.varInt(),
                    heightMax: r.i16le(),
                    materials: readSurface(r),
                });
            }
            return list;
        });

        let surface: BiomeSurfaceBuilder | null = null;
        if (proto < ProtocolVersions.Latest) {
            surface = {
                materials: readOptional(r, () => readSurface(r)),
                overworld: r.bool(),
                swamp: r.bool(),
                frozen: r.bool(),
                end: r.bool(),
                mesa: readOptional(r, () => readMesa(r)),
                capped: readOptional(r, () => readCapped(r)),
                gradient: null,
            };
        }

        const overworldRules = readOptional(r, (): BiomeOverworldRules => {
            const hills = readWeights(r);
            const mutate = readWeights(r);
            const river = readWeights(r);
            const shore = readWeights(r);
            const preHills = readConditionalList(r);
            const postShore = readConditionalList(r);
            const climateCount = r.varUInt();
            const climateList: BiomeTemperatureWeight[] = [];
            for (let i = 0; i < climateCount; i++) {
                climateList.push({
                    temperature: r.varInt(),
                    weight: r.u32le(),
                });
            }
            return {
                hills,
                mutate,
                river,
                shore,
                preHills,
                postShore,
                climate: climateList,
            };
        });

        const multiNoise = readOptional(r, (): [number, number, number, number, number] => [
            r.f32le(),
            r.f32le(),
            r.f32le(),
            r.f32le(),
            r.f32le(),
        ]);

        const legacyRules = readOptional(r, () => readConditionalList(r));

        const replacements = readOptional(r, () => {
            const count = r.varUInt();
            const list: BiomeReplacementData[] = [];
            for (let i = 0; i < count; i++) {
                const biome = r.i16le();
                const dimension = r.i16le();
                const targetCount = r.varUInt();
                const targetBiomes: number[] = [];
                for (let j = 0; j < targetCount; j++) {
                    targetBiomes.push(r.i16le());
                }
                list.push({
                    biome,
                    dimension,
                    targetBiomes,
                    amount: r.f32le(),
                    frequencyScale: r.f32le(),
                    replacementIndex: r.u32le(),
                });
            }
            return list;
        });

        const villageType = proto >= ProtocolVersions.Protocol1_26_10
            ? readOptional(r, () => r.u8())
            : null;

        let subsurface: BiomeSurfaceBuilder | null = null;
        if (proto >= ProtocolVersions.Protocol1_26_30) {
            surface = readOptional(r, () => readSurfaceBuilder(r));
            subsurface = readOptional(r, () => readSurfaceBuilder(r));
        }

        return {
            climate,
            features,
            mountain,
            adjustments,
            overworldRules,
            multiNoise,
            legacyRules,
            replacements,
            villageType,
            surface,
            subsurface,
        };
    });

    return {
        nameIndex,
        biomeId,
        temperature,
        downfall,
        foliageSnow,
        depth,
        scale,
        mapWaterColour,
        rain,
        tags,
        chunkGeneration,
    };
}

export function writeBiomeRecord(w: BinaryWriter, b: BiomeRecord, proto: number): void {
    w.i16le(b.nameIndex);
    w.i16le(b.biomeId);
    w.f32le(b.temperature);
    w.f32le(b.downfall);
    w.f32le(b.foliageSnow);
    w.f32le(b.depth);
    w.f32le(b.scale);
    w.i32le(b.mapWaterColour);
    w.bool(b.rain);

    writeOptional(w, b.tags, (tags) => {
        w.varUInt(tags.length);
        for (const t of tags) w.u16le(t);
    });

    if (proto < ProtocolVersions.Latest) {
        w.bool(false);
        return;
    }

    writeOptional(w, b.chunkGeneration, (g) => {
        writeOptional(w, g.climate, (c) => {
            for (const v of c) w.f32le(v);
        });

        writeOptional(w, g.features, (features) => {
            w.varUInt(features.length);
            for (const f of features) {
                w.varUInt(f.coords.length);
                for (const c of f.coords) {
                    w.varInt(c.minValueType);
                    w.i16le(c.minValue);
                    w.varInt(c.maxValueType);
                    w.i16le(c.maxValue);
                    w.u32le(c.gridOffset);
                    w.u32le(c.gridStepSize);
                    w.varInt(c.distribution);
                }
                w.varInt(f.order);
                w.varInt(f.chancePercentType);
                w.i16le(f.chancePercent);
                w.i32le(f.chanceNumerator);
                w.i32le(f.chanceDenominator);
                w.varInt(f.iterationsType);
                w.i16le(f.iterations);
                w.i16le(f.feature);
                w.i16le(f.identifier);
                w.i16le(f.pass);
                w.bool(f.canUseInternal);
            }
        });

        writeOptional(w, g.mountain, (m) => {
            w.i32le(mapSignedBlock(m.steepBlock, proto));
            w.bool(m.northSlopes);
            w.bool(m.southSlopes);
            w.bool(m.westSlopes);
            w.bool(m.eastSlopes);
            w.bool(m.topSlideEnabled);
        });

        writeOptional(w, g.adjustments, (adjustments) => {
            w.varUInt(adjustments.length);
            for (const a of adjustments) {
                w.f32le(a.frequencyScale);
                w.f32le(a.lowerBound);
                w.f32le(a.upperBound);
                w.varInt(a.heightMinType);
                w.i16le(a.heightMin);
                w.varInt(a.heightMaxType);
                w.i16le(a.heightMax);
                writeSurface(w, a.materials, proto);
            }
        });

        if (proto < ProtocolVersions.Protocol1_26_30) {
            const s = g.surface;
            writeOptional(w, s?.materials ?? null, (m) => writeSurface(w, m, proto));
            w.bool(s?.overworld ?? false);
            w.bool(s?.swamp ?? false);
            w.bool(s?.frozen ?? false);
            w.bool(s?.end ?? false);
            writeOptional(w, s?.mesa ?? null, (m) => writeMesa(w, m, proto));
            writeOptional(w, s?.capped ?? null, (c) => writeCapped(w, c, proto));
        }

        writeOptional(w, g.overworldRules, (rules) => {
            writeWeights(w, rules.hills);
            writeWeights(w, rules.mutate);
            writeWeights(w, rules.river);
            writeWeights(w, rules.shore);
            writeConditionalList(w, rules.preHills);
            writeConditionalList(w, rules.postShore);
            w.varUInt(rules.climate.length);
            for (const c of rules.climate) {
                w.varInt(c.temperature);
                w.u32le(c.weight);
            }
        });

        writeOptional(w, g.multiNoise, (mn) => {
            for (const v of mn) w.f32le(v);
        });

        writeOptional(w, g.legacyRules, (lr) => writeConditionalList(w, lr));

        writeOptional(w, g.replacements, (replacements) => {
            w.varUInt(replacements.length);
            for (const rp of replacements) {
                w.i16le(rp.biome);
                w.i16le(rp.dimension);
                w.varUInt(rp.targetBiomes.length);
                for (const tg of rp.targetBiomes) w.i16le(tg);
                w.f32le(rp.amount);
                w.f32le(rp.frequencyScale);
                w.u32le(rp.replacementIndex);
            }
        });

        if (proto >= ProtocolVersions.Protocol1_26_10) {
            writeOptional(w, g.villageType, (v) => w.u8(v));
        }

        if (proto >= ProtocolVersions.Protocol1_26_30) {
            writeOptional(w, g.surface, (s) => writeSurfaceBuilder(w, s, proto));
            writeOptional(w, g.subsurface, (sub) => writeSurfaceBuilder(w, sub, proto));
        }
    });
}
