import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

// @notice: поскольку мне было впадлу в ноль писать стартгейм, нейрослопАГ решил проблемку костылем

export class StartGamePacket implements Packet {
    readonly pid = PacketIds.StartGame;
    bodyBeforeJoinInfo: Buffer = Buffer.alloc(0);
    hasJoinInfo = false;
    rawJoinInfoV944: Buffer = Buffer.alloc(0);
    tailStrings: Buffer = Buffer.alloc(0);
    fallbackRaw: Buffer | null = null;

    read(r: BinaryReader, protocol: number): void {
        const full = r.bytes(r.remaining);

        if (protocol <= ProtocolVersions.Protocol1_26_0) {
            this.fallbackRaw = full;
            return;
        }

        if (full.length >= 8) {
            const last8 = full.subarray(-8);
            if (
                last8[0] === 0x01 &&
                last8[1] === 0x00 &&
                last8[2] === 0x00 &&
                last8[3] === 0x00 &&
                last8[4] === 0x00 &&
                last8[5] === 0x00 &&
                last8[6] === 0x00 &&
                last8[7] === 0x00
            ) {
                this.fallbackRaw = null;
                this.bodyBeforeJoinInfo = full.subarray(0, -8);
                this.hasJoinInfo = true;
                this.rawJoinInfoV944 = full.subarray(-8, -4);
                this.tailStrings = full.subarray(-4);
                return;
            }
        }

        this.fallbackRaw = full;
    }

    write(w: BinaryWriter, protocol: number): void {
        if (this.fallbackRaw !== null) {
            if (protocol < ProtocolVersions.Latest && this.fallbackRaw.length >= 35) {
                const copy = Buffer.from(this.fallbackRaw);
                copy.fill(0, copy.length - 35, copy.length - 27);
                w.bytes(copy);
                return;
            }
            w.bytes(this.fallbackRaw);
            return;
        }

        if (protocol < ProtocolVersions.Latest && this.bodyBeforeJoinInfo.length >= 27) {
            const bodyCopy = Buffer.from(this.bodyBeforeJoinInfo);
            bodyCopy.fill(0, bodyCopy.length - 27, bodyCopy.length - 19);
            w.bytes(bodyCopy);
        } else {
            w.bytes(this.bodyBeforeJoinInfo);
        }

        if (protocol <= ProtocolVersions.Protocol1_26_0) {
            if (this.hasJoinInfo) {
                w.bool(true);
                w.bool(false);
            } else {
                w.bool(false);
            }
        } else {
            w.bytes(this.rawJoinInfoV944);
        }

        w.bytes(this.tailStrings);
    }

}

registerPacket(PacketIds.StartGame, StartGamePacket);
