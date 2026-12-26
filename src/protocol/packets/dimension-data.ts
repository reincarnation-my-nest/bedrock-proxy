import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export interface DimensionDefinition {
    id: string;
    minimumHeight: number;
    maximumHeight: number;
    generatorType: number;
    dimensionType: number;
    packId: Buffer;
    defaultBiome: string;
    cloudHeight: number;
    isRenderClouds: boolean;
}

export class DimensionDataPacket implements Packet {
    readonly pid = PacketIds.DimensionData;
    definitions: DimensionDefinition[] = [];

    read(r: BinaryReader, protocol: number): void {
        const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;
        const count = r.varUInt();
        this.definitions = [];

        for (let i = 0; i < count; i++) {
            const id = r.string();
            const minimumHeight = r.varInt();
            const maximumHeight = minimumHeight + r.varInt();
            const generatorType = r.varInt();
            const dimensionType = r.varInt();
            const packId = r.bytes(16);
            const defaultBiome = r.string();
            const cloudHeight = isV2225 ? r.varInt() : 192;
            const isRenderClouds = isV2225 ? r.bool() : true;

            this.definitions.push({
                id,
                minimumHeight,
                maximumHeight,
                generatorType,
                dimensionType,
                packId,
                defaultBiome,
                cloudHeight,
                isRenderClouds,
            });
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;
        w.varUInt(this.definitions.length);

        for (const def of this.definitions) {
            w.string(def.id);
            w.varInt(def.minimumHeight);
            w.varInt(def.maximumHeight - def.minimumHeight);
            w.varInt(def.generatorType);
            w.varInt(def.dimensionType);
            w.bytes(def.packId);
            w.string(def.defaultBiome);

            if (isV2225) {
                w.varInt(def.cloudHeight);
                w.bool(def.isRenderClouds);
            }
        }
    }
}

registerPacket(PacketIds.DimensionData, DimensionDataPacket);
