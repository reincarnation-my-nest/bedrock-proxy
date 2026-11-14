import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export class ClientToServerHandshakePacket implements Packet {
    readonly pid = PacketIds.ClientToServerHandshake;

    read(_r: BinaryReader): void { /* nothing to do */ }
    write(_w: BinaryWriter): void { /* nothing to do */ }
}

registerPacket(PacketIds.ClientToServerHandshake, ClientToServerHandshakePacket);
