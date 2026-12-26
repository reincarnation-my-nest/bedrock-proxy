import type { BinaryReader, BinaryWriter } from '../binary.js';
import { ProtocolVersions } from '../versions.js';
import { type GameRule, readGameRules, writeGameRules } from './game-rule.js';

export interface ExperimentData {
    name: string;
    enabled: boolean;
}

export interface EducationSharedResourceURI {
    buttonName: string;
    linkUri: string;
}

export class LevelSettings {
    worldSeed = 0n;
    spawnBiomeType = 0;
    userDefinedBiomeName = '';
    dimension = 0;
    generator = 1;
    worldGameMode = 0;
    hardcore = false;
    difficulty = 1;
    worldSpawn: [number, number, number] = [0, 0, 0];
    achievementsDisabled = false;
    editorWorldType = 0;
    createdInEditor = false;
    exportedFromEditor = false;
    editorLevelMigrationVersion = 0;
    dayCycleLockTime = 0;
    educationEditionOffer = 0;
    educationFeaturesEnabled = false;
    educationProductId = '';
    rainLevel = 0;
    lightningLevel = 0;
    confirmedPlatformLockedContent = false;
    multiPlayerGame = true;
    lanBroadcastEnabled = true;
    xblBroadcastMode = 0;
    platformBroadcastMode = 0;
    commandsEnabled = true;
    texturePackRequired = false;
    gameRules: GameRule[] = [];
    experiments: ExperimentData[] = [];
    experimentsPreviouslyToggled = false;
    bonusChestEnabled = false;
    startWithMapEnabled = false;
    playerPermissions = 1;
    serverChunkTickRadius = 4;
    hasLockedBehaviourPack = false;
    hasLockedTexturePack = false;
    fromLockedWorldTemplate = false;
    msaGamerTagsOnly = false;
    fromWorldTemplate = false;
    worldTemplateSettingsLocked = false;
    onlySpawnV1Villagers = false;
    personaDisabled = false;
    customSkinsDisabled = false;
    emoteChatMuted = false;
    baseGameVersion = '*';
    limitedWorldWidth = 0;
    limitedWorldDepth = 0;
    newNether = true;
    educationSharedResourceUri: EducationSharedResourceURI = { buttonName: '', linkUri: '' };
    forceExperimentalGameplay: boolean | null = null;
    chatRestrictionLevel = 0;
    disablePlayerInteractions = false;
    serverEditorConnectionPolicy = 0;
    allowAnonymousBlockDropsInEditorWorlds = false;

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        this.worldSeed = r.i64le();
        this.spawnBiomeType = r.i16le();
        this.userDefinedBiomeName = r.string();
        this.dimension = r.varInt();
        this.generator = r.varInt();
        this.worldGameMode = r.varInt();
        this.hardcore = r.bool();
        this.difficulty = r.varInt();
        this.worldSpawn = [r.varInt(), r.varInt(), r.varInt()];
        this.achievementsDisabled = r.bool();
        this.editorWorldType = r.varInt();
        this.createdInEditor = r.bool();
        this.exportedFromEditor = r.bool();
        this.editorLevelMigrationVersion = protocol >= ProtocolVersions.Protocol1_26_60 ? r.u8() : 0;
        this.dayCycleLockTime = r.varInt();
        this.educationEditionOffer = isV2168 ? r.varUInt() : r.varInt();
        this.educationFeaturesEnabled = r.bool();
        this.educationProductId = r.string();
        this.rainLevel = r.f32le();
        this.lightningLevel = r.f32le();
        this.confirmedPlatformLockedContent = r.bool();
        this.multiPlayerGame = r.bool();
        this.lanBroadcastEnabled = r.bool();
        this.xblBroadcastMode = r.varInt();
        this.platformBroadcastMode = r.varInt();
        this.commandsEnabled = r.bool();
        this.texturePackRequired = r.bool();

        this.gameRules = readGameRules(r, protocol);

        const expCount = r.u32le();
        this.experiments = [];
        for (let i = 0; i < expCount; i++) {
            this.experiments.push({
                name: r.string(),
                enabled: r.bool(),
            });
        }
        this.experimentsPreviouslyToggled = r.bool();

        this.bonusChestEnabled = r.bool();
        this.startWithMapEnabled = r.bool();
        this.playerPermissions = isV2168 ? r.u8() : r.varInt();
        this.serverChunkTickRadius = r.i32le();
        this.hasLockedBehaviourPack = r.bool();
        this.hasLockedTexturePack = r.bool();
        this.fromLockedWorldTemplate = r.bool();
        this.msaGamerTagsOnly = r.bool();
        this.fromWorldTemplate = r.bool();
        this.worldTemplateSettingsLocked = r.bool();
        this.onlySpawnV1Villagers = r.bool();
        this.personaDisabled = r.bool();
        this.customSkinsDisabled = r.bool();
        this.emoteChatMuted = r.bool();
        this.baseGameVersion = r.string();
        this.limitedWorldWidth = r.i32le();
        this.limitedWorldDepth = r.i32le();
        this.newNether = r.bool();
        this.educationSharedResourceUri = {
            buttonName: r.string(),
            linkUri: r.string(),
        };
        this.forceExperimentalGameplay = r.bool() ? r.bool() : null;
        this.chatRestrictionLevel = r.u8();
        this.disablePlayerInteractions = r.bool();

        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            this.serverEditorConnectionPolicy = r.varInt();
            this.allowAnonymousBlockDropsInEditorWorlds = r.bool();
        } else {
            this.serverEditorConnectionPolicy = 0;
            this.allowAnonymousBlockDropsInEditorWorlds = false;
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        w.i64le(this.worldSeed);
        w.i16le(this.spawnBiomeType);
        w.string(this.userDefinedBiomeName);
        w.varInt(this.dimension);
        w.varInt(this.generator);
        w.varInt(this.worldGameMode);
        w.bool(this.hardcore);
        w.varInt(this.difficulty);
        w.varInt(this.worldSpawn[0]);
        w.varInt(this.worldSpawn[1]);
        w.varInt(this.worldSpawn[2]);
        w.bool(this.achievementsDisabled);
        w.varInt(this.editorWorldType);
        w.bool(this.createdInEditor);
        w.bool(this.exportedFromEditor);
        if (protocol >= ProtocolVersions.Protocol1_26_60) {
            w.u8(this.editorLevelMigrationVersion);
        }
        w.varInt(this.dayCycleLockTime);
        if (isV2168) {
            w.varUInt(this.educationEditionOffer);
        } else {
            w.varInt(this.educationEditionOffer);
        }
        w.bool(this.educationFeaturesEnabled);
        w.string(this.educationProductId);
        w.f32le(this.rainLevel);
        w.f32le(this.lightningLevel);
        w.bool(this.confirmedPlatformLockedContent);
        w.bool(this.multiPlayerGame);
        w.bool(this.lanBroadcastEnabled);
        w.varInt(this.xblBroadcastMode);
        w.varInt(this.platformBroadcastMode);
        w.bool(this.commandsEnabled);
        w.bool(this.texturePackRequired);

        writeGameRules(w, this.gameRules, protocol);

        w.u32le(this.experiments.length);
        for (const exp of this.experiments) {
            w.string(exp.name);
            w.bool(exp.enabled);
        }
        w.bool(this.experimentsPreviouslyToggled);

        w.bool(this.bonusChestEnabled);
        w.bool(this.startWithMapEnabled);
        if (isV2168) {
            w.u8(this.playerPermissions);
        } else {
            w.varInt(this.playerPermissions);
        }
        w.i32le(this.serverChunkTickRadius);
        w.bool(this.hasLockedBehaviourPack);
        w.bool(this.hasLockedTexturePack);
        w.bool(this.fromLockedWorldTemplate);
        w.bool(this.msaGamerTagsOnly);
        w.bool(this.fromWorldTemplate);
        w.bool(this.worldTemplateSettingsLocked);
        w.bool(this.onlySpawnV1Villagers);
        w.bool(this.personaDisabled);
        w.bool(this.customSkinsDisabled);
        w.bool(this.emoteChatMuted);
        w.string(this.baseGameVersion);
        w.i32le(this.limitedWorldWidth);
        w.i32le(this.limitedWorldDepth);
        w.bool(this.newNether);
        w.string(this.educationSharedResourceUri.buttonName);
        w.string(this.educationSharedResourceUri.linkUri);

        if (this.forceExperimentalGameplay !== null) {
            w.bool(true);
            w.bool(this.forceExperimentalGameplay);
        } else {
            w.bool(false);
        }

        w.u8(this.chatRestrictionLevel);
        w.bool(this.disablePlayerInteractions);

        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            w.varInt(this.serverEditorConnectionPolicy);
            w.bool(this.allowAnonymousBlockDropsInEditorWorlds);
        }
    }
}
