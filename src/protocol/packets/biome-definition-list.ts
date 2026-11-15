import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

// @notice: костыльный нейрослоп вариант

interface BiomeEntry {
    nameIndex: number;
    id: number;
    fixedFloatsAndColor: Buffer;
    tags: number[] | null;
    rawChunkGen: Buffer;
}

function skipCoordinate(r: BinaryReader): void {
    r.varInt(); // minValueType
    r.skip(2);  // minValue string index
    r.varInt(); // maxValueType
    r.skip(2);  // maxValue string index
    r.skip(8);  // gridOffset + gridStepSize
    r.varInt(); // distribution
}

function skipScatterParam(r: BinaryReader): void {
    const coordCount = r.varUInt();
    for (let i = 0; i < coordCount; i++) skipCoordinate(r);
    r.varInt(); // evalOrder
    r.varInt(); // chancePercentType
    r.skip(2);  // chancePercent index
    r.skip(8);  // chanceNumerator + chanceDenominator
    r.varInt(); // iterationsType
    r.skip(2);  // iterations index
}

function skipSurfaceMaterial(r: BinaryReader): void {
    r.skip(24);
}

function skipConditionalTransformation(r: BinaryReader): void {
    const count = r.varUInt();
    r.skip(count * 6); // weightedBiomes
    r.skip(6);         // conditionJson
}

function skipBiomeSurfaceBuilderData(r: BinaryReader): void {
    if (r.bool()) skipSurfaceMaterial(r);
    r.skip(4);
    if (r.bool()) r.skip(10); // mesaSurface
    if (r.bool()) { // cappedSurface
        const floorCount = r.varUInt();
        r.skip(floorCount * 4);
        const ceilCount = r.varUInt();
        r.skip(ceilCount * 4);
        if (r.bool()) r.skip(4); // seaBlock
        if (r.bool()) r.skip(4); // foundationBlock
        if (r.bool()) r.skip(4); // beachBlock
    }
    if (r.bool()) {
        const nonRepCount = r.varUInt();
        r.skip(nonRepCount * 4);
        const gradCount = r.varUInt();
        r.skip(gradCount * 4);
        r.string();
        r.skip(4);
        const ampCount = r.varUInt();
        r.skip(ampCount * 4);
    }
}

function skipChunkGenDataV975(r: BinaryReader): void {
    // 1. climate (в v844+ это 4x f32le = 16 байт)
    if (r.bool()) r.skip(16);

    // 2. consolidatedFeatures
    if (r.bool()) {
        const count = r.varUInt();
        for (let i = 0; i < count; i++) {
            skipScatterParam(r);
            r.skip(7); // feature (u16le) + identifier (u16le) + pass (u16le) + internalUse (bool)
        }
    }

    // 3. mountainParams
    if (r.bool()) r.skip(9); // steepBlock (i32le) + 5x bool

    // 4. surfaceMaterialAdjustment
    if (r.bool()) {
        const count = r.varUInt();
        for (let i = 0; i < count; i++) {
            r.skip(12); // 3x f32le
            r.varInt(); // heightMinType
            r.skip(2);  // heightMin
            r.varInt(); // heightMaxType
            r.skip(2);  // heightMax
            skipSurfaceMaterial(r);
        }
    }

    // 5. overworldGenRules
    if (r.bool()) {
        for (let arr = 0; arr < 4; arr++) {
            const c = r.varUInt();
            r.skip(c * 6); // biome (u16le) + weight (u32le)
        }
        for (let arr = 0; arr < 2; arr++) {
            const c = r.varUInt();
            for (let i = 0; i < c; i++) skipConditionalTransformation(r);
        }
        const climateCount = r.varUInt();
        for (let i = 0; i < climateCount; i++) {
            r.varInt(); // temperature
            r.skip(4);  // weight
        }
    }

    // 6. multinoiseGenRules
    if (r.bool()) r.skip(20); // 5x f32le

    // 7. legacyWorldGenRules
    if (r.bool()) {
        const count = r.varUInt();
        for (let i = 0; i < count; i++) skipConditionalTransformation(r);
    }

    // 8. biomeReplacements
    if (r.bool()) {
        const count = r.varUInt();
        for (let i = 0; i < count; i++) {
            r.skip(4); // biome (u16le) + dimension (u16le)
            const targetCount = r.varUInt();
            r.skip(targetCount * 2);
            r.skip(12); // amount (f32le) + noiseFrequencyScale (f32le) + replacementIndex (i32le)
        }
    }

    // 9. villageType
    if (r.bool()) r.skip(1);

    // 10. surfaceBuilderData (Optional<BiomeSurfaceBuilderData>)
    if (r.bool()) skipBiomeSurfaceBuilderData(r);

    // 11. subsurfaceBuilderData (Optional<BiomeSurfaceBuilderData>)
    if (r.bool()) skipBiomeSurfaceBuilderData(r);
}


export class BiomeDefinitionListPacket implements Packet {
    readonly pid = PacketIds.BiomeDefinitionList; // 0x7a (122)
    biomes: BiomeEntry[] = [];
    strings: string[] = [];
    rawPacket: Buffer = Buffer.alloc(0);

    read(r: BinaryReader, protocol: number): void {
        if (protocol <= ProtocolVersions.Protocol1_26_10) {
            this.rawPacket = r.bytes(r.remaining);
            return;
        }

        const startOffset = r.offset;
        const biomeCount = r.varUInt();
        this.biomes = [];

        for (let i = 0; i < biomeCount; i++) {
            const nameIndex = r.u16le();
            const id = r.u16le();
            const fixedFloatsAndColor = r.bytes(25);

            let tags: number[] | null = null;
            if (r.bool()) {
                const tagLen = r.varUInt();
                tags = [];
                for (let t = 0; t < tagLen; t++) {
                    tags.push(r.u16le());
                }
            }

            const chunkGenStart = r.offset;
            if (r.bool()) {
                skipChunkGenDataV975(r);
            }
            const rawChunkGen = r.data.subarray(chunkGenStart, r.offset);

            this.biomes.push({
                nameIndex,
                id,
                fixedFloatsAndColor,
                tags,
                rawChunkGen,
            });
        }

        const strCount = r.varUInt();
        this.strings = [];
        for (let i = 0; i < strCount; i++) {
            this.strings.push(r.string());
        }

        this.rawPacket = r.data.subarray(startOffset, r.offset);
    }

    write(w: BinaryWriter, protocol: number): void {
        if (protocol > ProtocolVersions.Protocol1_26_10) {
            w.bytes(this.rawPacket);
            return;
        }

        w.varUInt(this.biomes.length);
        for (const b of this.biomes) {
            w.u16le(b.nameIndex);
            w.u16le(b.id);
            w.bytes(b.fixedFloatsAndColor);

            if (b.tags !== null) {
                w.bool(true);
                w.varUInt(b.tags.length);
                for (const t of b.tags) {
                    w.u16le(t);
                }
            } else {
                w.bool(false);
            }

            w.bool(false);
        }

        w.varUInt(this.strings.length);
        for (const s of this.strings) {
            w.string(s);
        }
    }
}

registerPacket(PacketIds.BiomeDefinitionList, BiomeDefinitionListPacket);
