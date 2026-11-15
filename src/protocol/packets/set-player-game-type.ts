import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export class SetPlayerGameTypePacket implements Packet {
    readonly pid = PacketIds.SetPlayerGameType;
    gamemode = 0;

    constructor(gamemode = 0) {
        this.gamemode = gamemode;
    }

    read(r: BinaryReader): void {
        this.gamemode = r.varInt();
    }

    write(w: BinaryWriter): void {
        w.varInt(this.gamemode);
    }
}

registerPacket(PacketIds.SetPlayerGameType, SetPlayerGameTypePacket);
