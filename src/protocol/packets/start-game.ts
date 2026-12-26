import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { readRawCompoundTag } from '../codec/nbt.js';
import { LevelSettings } from '../types/level-settings.js';
import {
    type ServerJoinInformation,
    readServerJoinInformation,
    writeServerJoinInformation,
} from '../types/server-join-info.js';

export interface BlockEntry {
    name: string;
    rawPropertiesNbt: Buffer;
}

export class StartGamePacket implements Packet {
    readonly pid = PacketIds.StartGame;

    entityUniqueId = 0n;
    entityRuntimeId = 0n;
    playerGameMode = 0;
    playerPosition: [number, number, number] = [0, 0, 0];
    pitch = 0;
    yaw = 0;

    levelSettings = new LevelSettings();

    levelId = '';
    worldName = '';
    templateContentIdentity = '';
    trial = false;

    rewindHistorySize = 0;
    serverAuthoritativeBlockBreaking = false;

    time = 0n;
    enchantmentSeed = 0;
    blocks: BlockEntry[] = [];
    multiPlayerCorrelationId = '';
    serverAuthoritativeInventory = true;
    gameVersion = '';
    rawPropertyDataNbt: Buffer = Buffer.from([0x0a, 0x00, 0x00]);
    serverBlockStateChecksum = 0n;
    worldTemplateId: Buffer = Buffer.alloc(16);
    clientSideGeneration = false;
    useBlockNetworkIdHashes = true;
    serverAuthoritativeSound = false;
    isLoggingChat = false;
    serverJoinInformation: ServerJoinInformation | null = null;

    serverId = '';
    scenarioId = '';
    worldId = '';
    ownerId = '';

    read(r: BinaryReader, protocol: number): void {
        this.entityUniqueId = r.varInt64();
        this.entityRuntimeId = r.varUInt64();
        this.playerGameMode = r.varInt();
        this.playerPosition = [r.f32le(), r.f32le(), r.f32le()];
        this.pitch = r.f32le();
        this.yaw = r.f32le();

        this.levelSettings.read(r, protocol);

        this.levelId = r.string();
        this.worldName = r.string();
        this.templateContentIdentity = r.string();
        this.trial = r.bool();

        this.rewindHistorySize = r.varInt();
        this.serverAuthoritativeBlockBreaking = r.bool();

        this.time = r.i64le();
        this.enchantmentSeed = r.varInt();

        const blockCount = r.varUInt();
        this.blocks = [];
        for (let i = 0; i < blockCount; i++) {
            const name = r.string();
            const rawPropertiesNbt = readRawCompoundTag(r);
            this.blocks.push({ name, rawPropertiesNbt });
        }

        this.multiPlayerCorrelationId = r.string();
        this.serverAuthoritativeInventory = r.bool();
        this.gameVersion = r.string();
        this.rawPropertyDataNbt = readRawCompoundTag(r);
        this.serverBlockStateChecksum = r.u64le();
        this.worldTemplateId = r.bytes(16);
        this.clientSideGeneration = r.bool();
        this.useBlockNetworkIdHashes = r.bool();
        this.serverAuthoritativeSound = r.bool();

        if (protocol === ProtocolVersions.Protocol1_26_30) {
            this.isLoggingChat = r.bool();
        } else {
            this.isLoggingChat = false;
        }

        this.serverJoinInformation = r.bool()
            ? readServerJoinInformation(r, protocol)
            : null;

        this.serverId = r.string();
        this.scenarioId = r.string();
        this.worldId = r.string();
        this.ownerId = r.string();
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varInt64(this.entityUniqueId);
        w.varUInt64(this.entityRuntimeId);
        w.varInt(this.playerGameMode);
        w.f32le(this.playerPosition[0]);
        w.f32le(this.playerPosition[1]);
        w.f32le(this.playerPosition[2]);
        w.f32le(this.pitch);
        w.f32le(this.yaw);

        this.levelSettings.write(w, protocol);

        w.string(this.levelId);
        w.string(this.worldName);
        w.string(this.templateContentIdentity);
        w.bool(this.trial);

        w.varInt(this.rewindHistorySize);
        w.bool(this.serverAuthoritativeBlockBreaking);

        w.i64le(this.time);
        w.varInt(this.enchantmentSeed);

        w.varUInt(this.blocks.length);
        for (const b of this.blocks) {
            w.string(b.name);
            w.bytes(b.rawPropertiesNbt);
        }

        w.string(this.multiPlayerCorrelationId);
        w.bool(this.serverAuthoritativeInventory);
        w.string(this.gameVersion);
        w.bytes(this.rawPropertyDataNbt);

        w.u64le(protocol < ProtocolVersions.Latest ? 0n : this.serverBlockStateChecksum);

        w.bytes(this.worldTemplateId);
        w.bool(protocol < ProtocolVersions.Latest ? false : this.clientSideGeneration);
        w.bool(this.useBlockNetworkIdHashes);
        w.bool(this.serverAuthoritativeSound);

        if (protocol === ProtocolVersions.Protocol1_26_30) {
            w.bool(this.isLoggingChat);
        }

        if (this.serverJoinInformation !== null) {
            w.bool(true);
            writeServerJoinInformation(w, this.serverJoinInformation, protocol);
        } else {
            w.bool(false);
        }

        w.string(this.serverId);
        w.string(this.scenarioId);
        w.string(this.worldId);
        w.string(this.ownerId);
    }
}

registerPacket(PacketIds.StartGame, StartGamePacket);
