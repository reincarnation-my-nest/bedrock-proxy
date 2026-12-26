import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export interface TexturePackInfo {
    uuid: string;
    version: string;
    size: bigint;
    encryptionKey: string;
    subPackName: string;
    contentIdentity: string;
    hasScripts: boolean;
    isAddonPack: boolean;
    rtxEnabled: boolean;
    cdnUrl: string;
}

function readTexturePack(r: BinaryReader): TexturePackInfo {
    return {
        uuid: r.string(),
        version: r.string(),
        size: r.u64le(),
        encryptionKey: r.string(),
        subPackName: r.string(),
        contentIdentity: r.string(),
        hasScripts: r.bool(),
        isAddonPack: r.bool(),
        rtxEnabled: r.bool(),
        cdnUrl: r.string(),
    };
}

function writeTexturePack(w: BinaryWriter, pack: TexturePackInfo): void {
    w.string(pack.uuid);
    w.string(pack.version);
    w.u64le(pack.size);
    w.string(pack.encryptionKey);
    w.string(pack.subPackName);
    w.string(pack.contentIdentity);
    w.bool(pack.hasScripts);
    w.bool(pack.isAddonPack);
    w.bool(pack.rtxEnabled);
    w.string(pack.cdnUrl);
}

export class ResourcePacksInfoPacket implements Packet {
    readonly pid = PacketIds.ResourcePacksInfo;

    mustAccept = false;
    hasAddons = false;
    hasScripts = false;
    forceDisableVibrantVisuals = false;
    worldTemplateUuid: Buffer = Buffer.alloc(16);
    worldTemplateVersion = '';
    texturePacks: TexturePackInfo[] = [];

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        this.mustAccept = r.bool();
        this.hasAddons = r.bool();
        this.hasScripts = r.bool();
        this.forceDisableVibrantVisuals = r.bool();
        this.worldTemplateUuid = r.bytes(16);
        this.worldTemplateVersion = r.string();

        const count = isV2168 ? r.varUInt() : r.u16le();
        this.texturePacks = Array.from({ length: count }, () => readTexturePack(r));
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        w.bool(this.mustAccept);
        w.bool(this.hasAddons);
        w.bool(this.hasScripts);
        w.bool(this.forceDisableVibrantVisuals);
        w.bytes(this.worldTemplateUuid);
        w.string(this.worldTemplateVersion);

        if (isV2168) {
            w.varUInt(this.texturePacks.length);
        } else {
            w.u16le(this.texturePacks.length);
        }

        for (const pack of this.texturePacks) {
            writeTexturePack(w, pack);
        }
    }
}

registerPacket(PacketIds.ResourcePacksInfo, ResourcePacksInfoPacket);
