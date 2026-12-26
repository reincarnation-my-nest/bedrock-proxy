import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

const RESPONSE_NAMES = [
    'cancel',
    'downloading',
    'downloadingfinished',
    'resourcepackstackfinished',
] as const;

export class ResourcePackClientResponsePacket implements Packet {
    readonly pid = PacketIds.ResourcePackClientResponse;

    response = 0;
    packsToDownload: string[] = [];

    read(r: BinaryReader, protocol: number): void {
        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            this.response = r.varUInt();
            r.string(); // cancel, downloading ...

            this.packsToDownload = [];
            if (this.response === 1) {
                const count = r.varUInt();
                for (let i = 0; i < count; i++) {
                    this.packsToDownload.push(r.string());
                }
            }
        } else {
            const legacyResponse = r.u8();
            this.response = Math.max(0, legacyResponse - 1);

            const count = r.u16le();
            this.packsToDownload = [];
            for (let i = 0; i < count; i++) {
                this.packsToDownload.push(r.string());
            }
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        if (protocol >= ProtocolVersions.Protocol1_26_40) {
            w.varUInt(this.response);
            w.string(RESPONSE_NAMES[this.response] ?? 'cancel');

            if (this.response === 1) {
                w.varUInt(this.packsToDownload.length);
                for (const pack of this.packsToDownload) {
                    w.string(pack);
                }
            }
        } else {
            w.u8(this.response + 1);
            w.u16le(this.packsToDownload.length);
            for (const pack of this.packsToDownload) {
                w.string(pack);
            }
        }
    }
}

registerPacket(PacketIds.ResourcePackClientResponse, ResourcePackClientResponsePacket);
