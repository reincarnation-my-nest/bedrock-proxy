import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export class ServerToClientHandshakePacket implements Packet {
    readonly pid = PacketIds.ServerToClientHandshake;
    jwt = '';

    read(r: BinaryReader, protocol: number): void { this.jwt = r.string(); }
    write(w: BinaryWriter, protocol: number): void { w.string(this.jwt); }
}

registerPacket(PacketIds.ServerToClientHandshake, ServerToClientHandshakePacket);
