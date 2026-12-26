import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { type SerializedSkin, readSkin, writeSkin } from '../codec/skin-codec.js';

export class PlayerSkinPacket implements Packet {
    readonly pid = PacketIds.PlayerSkin;

    uuid: Buffer = Buffer.alloc(16);
    skin!: SerializedSkin;
    newSkinName = '';
    oldSkinName = '';

    read(r: BinaryReader, protocol: number): void {
        this.uuid = r.bytes(16);
        this.skin = readSkin(r, protocol);
        this.newSkinName = r.string();
        this.oldSkinName = r.string();

        if (protocol < ProtocolVersions.Protocol1_26_40) {
            this.skin.trusted = r.bool();
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.bytes(this.uuid);
        writeSkin(w, this.skin, protocol);
        w.string(this.newSkinName);
        w.string(this.oldSkinName);

        if (protocol < ProtocolVersions.Protocol1_26_40) {
            w.bool(this.skin.trusted);
        }
    }
}

registerPacket(PacketIds.PlayerSkin, PlayerSkinPacket);
