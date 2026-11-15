import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export class ClientToServerHandshakePacket implements Packet {
    readonly pid = PacketIds.ClientToServerHandshake;

    read(_r: BinaryReader, protocol: number): void { /* nothing to do */ }
    write(_w: BinaryWriter, protocol: number): void { /* nothing to do */ }
}

registerPacket(PacketIds.ClientToServerHandshake, ClientToServerHandshakePacket);
