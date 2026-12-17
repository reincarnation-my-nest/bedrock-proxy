import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { type BiomeRecord, readBiomeRecord, writeBiomeRecord } from '../types/biome-data.js';

export class BiomeDefinitionListPacket implements Packet {
    readonly pid = PacketIds.BiomeDefinitionList;

    biomes: BiomeRecord[] = [];
    strings: string[] = [];

    read(r: BinaryReader, protocol: number): void {
        const count = r.varUInt();
        this.biomes = Array.from({ length: count }, () => readBiomeRecord(r, protocol));

        const strCount = r.varUInt();
        this.strings = Array.from({ length: strCount }, () => r.string());
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varUInt(this.biomes.length);
        for (const b of this.biomes) {
            writeBiomeRecord(w, b, protocol);
        }

        w.varUInt(this.strings.length);
        for (const s of this.strings) {
            w.string(s);
        }
    }
}

registerPacket(PacketIds.BiomeDefinitionList, BiomeDefinitionListPacket);
