import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export class RequestNetworkSettingsPacket implements Packet {
    readonly pid = PacketIds.RequestNetworkSettings;
    protocolVersion = 0;

    read(r: BinaryReader): void { this.protocolVersion = r.i32le(); }
    write(w: BinaryWriter): void { w.i32le(this.protocolVersion); }
}

registerPacket(PacketIds.RequestNetworkSettings, RequestNetworkSettingsPacket);
