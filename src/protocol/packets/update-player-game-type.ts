import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export class UpdatePlayerGameTypePacket implements Packet {
    readonly pid = PacketIds.UpdatePlayerGameType;
    gamemode = 0;
    playerUniqueId = 0n;
    tick = 0n;

    read(r: BinaryReader): void {
        this.gamemode = r.varInt();
        this.playerUniqueId = r.varInt64();
        this.tick = r.remaining > 0 ? r.varUInt64() : 0n;
    }

    write(w: BinaryWriter): void {
        w.varInt(this.gamemode);
        w.varInt64(this.playerUniqueId);
        w.varUInt64(this.tick);
    }
}

registerPacket(PacketIds.UpdatePlayerGameType, UpdatePlayerGameTypePacket);
