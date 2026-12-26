import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { type SerializedSkin, readSkin, writeSkin } from '../codec/skin-codec.js';

const ACTION_ADD = 0;
const ACTION_REMOVE = 1;

export interface PlayerListEntry {
    actionType: number;
    uuid: Buffer;
    entityUniqueId: bigint;
    username: string;
    xuid: string;
    playFabId: string;
    platformChatId: string;
    buildPlatform: number;
    skin?: SerializedSkin;
    teacher: boolean;
    host: boolean;
    subClient: boolean;
    playerColour: number;
}

function makeRemoveEntry(uuid: Buffer): PlayerListEntry {
    return {
        actionType: ACTION_REMOVE,
        uuid,
        entityUniqueId: 0n,
        username: '',
        xuid: '',
        playFabId: '',
        platformChatId: '',
        buildPlatform: 0,
        teacher: false,
        host: false,
        subClient: false,
        playerColour: 0,
    };
}

function readAddEntry(r: BinaryReader, uuid: Buffer, protocol: number): PlayerListEntry {
    const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;

    const entityUniqueId = r.varInt64();
    const username = r.string();
    const xuid = r.string();
    const playFabId = isV2225 ? r.string() : '';
    const platformChatId = r.string();
    const buildPlatform = r.i32le();
    const skin = readSkin(r, protocol);
    if (isV2225) {
        skin.playFabId = playFabId;
    }
    const teacher = r.bool();
    const host = r.bool();
    const subClient = r.bool();
    const playerColour = r.i32le();

    return {
        actionType: ACTION_ADD,
        uuid,
        entityUniqueId,
        username,
        xuid,
        playFabId: isV2225 ? playFabId : skin.playFabId,
        platformChatId,
        buildPlatform,
        skin,
        teacher,
        host,
        subClient,
        playerColour,
    };
}

function writeAddEntry(w: BinaryWriter, e: PlayerListEntry, protocol: number): void {
    const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;

    w.varInt64(e.entityUniqueId);
    w.string(e.username);
    w.string(e.xuid);
    if (isV2225) {
        w.string(e.skin?.playFabId ?? e.playFabId ?? '');
    }
    w.string(e.platformChatId);
    w.i32le(e.buildPlatform);
    writeSkin(w, e.skin!, protocol);
    w.bool(e.teacher);
    w.bool(e.host);
    w.bool(e.subClient);
    w.i32le(e.playerColour);
}

export class PlayerListPacket implements Packet {
    readonly pid = PacketIds.PlayerList;
    entries: PlayerListEntry[] = [];

    read(r: BinaryReader, protocol: number): void {
        this.entries = [];
        const count = protocol >= ProtocolVersions.Protocol1_26_40 ? r.varUInt() : 0;

        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            for (let i = 0; i < count; i++) {
                const variant = r.varUInt();
                r.u8();
                const uuid = r.bytes(16);
                if (variant !== 1) {
                    this.entries.push(makeRemoveEntry(uuid));
                } else {
                    this.entries.push(readAddEntry(r, uuid, protocol));
                }
            }
            return;
        }

        const actionType = r.u8();
        const legacyCount = r.varUInt();
        for (let i = 0; i < legacyCount; i++) {
            const uuid = r.bytes(16);
            if (actionType === ACTION_REMOVE) {
                this.entries.push(makeRemoveEntry(uuid));
            } else {
                this.entries.push(readAddEntry(r, uuid, protocol));
            }
        }

        if (actionType === ACTION_ADD) {
            for (const entry of this.entries) {
                const trusted = r.bool();
                if (entry.skin) entry.skin.trusted = trusted;
            }
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            w.varUInt(this.entries.length);
            for (const e of this.entries) {
                const isAdd = e.actionType === ACTION_ADD;
                w.varUInt(isAdd ? 1 : 0);
                w.u8(e.actionType);
                w.bytes(e.uuid);
                if (isAdd) writeAddEntry(w, e, protocol);
            }
            return;
        }

        const actionType = this.entries[0]?.actionType ?? ACTION_ADD;
        w.u8(actionType);
        w.varUInt(this.entries.length);
        for (const e of this.entries) {
            w.bytes(e.uuid);
            if (actionType === ACTION_ADD) writeAddEntry(w, e, protocol);
        }

        if (actionType === ACTION_ADD) {
            for (const e of this.entries) {
                w.bool(e.skin?.trusted ?? false);
            }
        }
    }
}

registerPacket(PacketIds.PlayerList, PlayerListPacket);
