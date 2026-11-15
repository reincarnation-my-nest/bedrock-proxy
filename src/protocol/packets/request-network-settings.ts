import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export class RequestNetworkSettingsPacket implements Packet {
    readonly pid = PacketIds.RequestNetworkSettings;
    protocolVersion = 0;

    read(r: BinaryReader, protocol: number): void { this.protocolVersion = r.i32be(); }
    write(w: BinaryWriter, protocol: number): void { w.i32be(this.protocolVersion); }
}

registerPacket(PacketIds.RequestNetworkSettings, RequestNetworkSettingsPacket);
