import type { BinaryReader, BinaryWriter } from '../binary.js';
import { ProtocolVersions } from '../versions.js';

export interface GatheringJoinInfo {
    experienceId: Buffer;
    experienceName: string;
    experienceWorldId: Buffer | null;
    experienceWorldName: string | null;
    creatorId: string;
    targetId: Buffer | null;
    scenarioId: string | null;
    serverId: string | null;
}

export interface StoreEntryPointInfo {
    storeId: string;
    storeName: string;
}

export interface PresenceInfo {
    experienceName: string | null;
    worldName: string | null;
    richPresenceId: string | null;
}

export interface ServerJoinInformation {
    gatheringJoinInfo: GatheringJoinInfo | null;
    storeEntryPointInfo: StoreEntryPointInfo | null;
    presenceInfo: PresenceInfo | null;
}

function readGatheringJoinInfo(r: BinaryReader): GatheringJoinInfo {
    return {
        experienceId: r.bytes(16),
        experienceName: r.string(),
        experienceWorldId: r.bool() ? r.bytes(16) : null,
        experienceWorldName: r.bool() ? r.string() : null,
        creatorId: r.string(),
        targetId: r.bool() ? r.bytes(16) : null,
        scenarioId: r.bool() ? r.string() : null,
        serverId: r.bool() ? r.string() : null,
    };
}

function writeGatheringJoinInfo(w: BinaryWriter, info: GatheringJoinInfo, protocol: number): void {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    w.bytes(info.experienceId);
    w.string(info.experienceName);

    if (!isV2168) {
        w.bytes(info.experienceWorldId ?? Buffer.alloc(16));
        w.string(info.experienceWorldName ?? '');
        w.string(info.creatorId);
        w.bytes(info.targetId ?? Buffer.alloc(16));
        w.string(info.scenarioId ?? '');
        w.string(info.serverId ?? '');
        return;
    }

    if (info.experienceWorldId) {
        w.bool(true);
        w.bytes(info.experienceWorldId);
    } else {
        w.bool(false);
    }

    if (info.experienceWorldName !== null) {
        w.bool(true);
        w.string(info.experienceWorldName);
    } else {
        w.bool(false);
    }

    w.string(info.creatorId);

    if (info.targetId) {
        w.bool(true);
        w.bytes(info.targetId);
    } else {
        w.bool(false);
    }

    if (info.scenarioId !== null) {
        w.bool(true);
        w.string(info.scenarioId);
    } else {
        w.bool(false);
    }

    if (info.serverId !== null) {
        w.bool(true);
        w.string(info.serverId);
    } else {
        w.bool(false);
    }
}

export function readServerJoinInformation(r: BinaryReader, protocol: number): ServerJoinInformation {
    const gatheringJoinInfo = r.bool() ? readGatheringJoinInfo(r) : null;
    const storeEntryPointInfo = r.bool()
        ? { storeId: r.string(), storeName: r.string() }
        : null;

    let presenceInfo: PresenceInfo | null = null;
    if (protocol >= ProtocolVersions.Protocol1_26_30) {
        if (r.bool()) {
            const experienceName = r.bool() ? r.string() : null;
            const worldName = r.bool() ? r.string() : null;
            const richPresenceId = r.string();
            presenceInfo = { experienceName, worldName, richPresenceId };
        }
    } else if (protocol >= ProtocolVersions.Protocol1_26_20) {
        if (r.bool()) {
            const experienceName = r.string();
            const worldName = r.string();
            const richPresenceId = r.string();
            presenceInfo = { experienceName, worldName, richPresenceId };
        }
    } else if (protocol >= ProtocolVersions.Protocol1_26_10) {
        presenceInfo = r.bool()
            ? {
                experienceName: null,
                worldName: null,
                richPresenceId: r.bool() ? r.string() : null,
            }
            : null;
    }

    return {
        gatheringJoinInfo,
        storeEntryPointInfo,
        presenceInfo,
    };
}

export function writeServerJoinInformation(
    w: BinaryWriter,
    info: ServerJoinInformation,
    protocol: number,
): void {
    if (info.gatheringJoinInfo) {
        w.bool(true);
        writeGatheringJoinInfo(w, info.gatheringJoinInfo);
    } else {
        w.bool(false);
    }

    if (info.storeEntryPointInfo) {
        w.bool(true);
        w.string(info.storeEntryPointInfo.storeId);
        w.string(info.storeEntryPointInfo.storeName);
    } else {
        w.bool(false);
    }

    if (protocol >= ProtocolVersions.Protocol1_26_30) {
        if (info.presenceInfo) {
            w.bool(true);
            if (info.presenceInfo.experienceName !== null) {
                w.bool(true);
                w.string(info.presenceInfo.experienceName);
            } else {
                w.bool(false);
            }
            if (info.presenceInfo.worldName !== null) {
                w.bool(true);
                w.string(info.presenceInfo.worldName);
            } else {
                w.bool(false);
            }
            w.string(info.presenceInfo.richPresenceId ?? '');
        } else {
            w.bool(false);
        }
    } else if (protocol >= ProtocolVersions.Protocol1_26_20) {
        if (info.presenceInfo) {
            w.bool(true);
            w.string(info.presenceInfo.experienceName ?? '');
            w.string(info.presenceInfo.worldName ?? '');
            w.string(info.presenceInfo.richPresenceId ?? '');
        } else {
            w.bool(false);
        }
    } else if (protocol >= ProtocolVersions.Protocol1_26_10) {
        if (info.presenceInfo) {
            w.bool(true);
            if (info.presenceInfo.richPresenceId !== null) {
                w.bool(true);
                w.string(info.presenceInfo.richPresenceId);
            } else {
                w.bool(false);
            }
        } else {
            w.bool(false);
        }
    }
}
