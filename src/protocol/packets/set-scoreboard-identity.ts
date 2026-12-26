import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export interface ScoreboardIdentityEntry {
    scoreboardId: bigint;
    entityId: bigint | null;
}

export class SetScoreboardIdentityPacket implements Packet {
    readonly pid = PacketIds.SetScoreboardIdentity;
    action = 0; // 0 = register, 1 = clear
    entries: ScoreboardIdentityEntry[] = [];

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        this.action = r.u8();
        const count = r.varUInt();
        this.entries = [];

        for (let i = 0; i !== count; i++) {
            const scoreboardId = r.varInt64();
            let entityId: bigint | null = null;
            if (isV2168) {
                if (r.bool()) entityId = r.varInt64();
            } else if (this.action === 0) {
                entityId = r.varInt64();
            }
            this.entries.push({ scoreboardId, entityId });
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        w.u8(this.action);
        w.varUInt(this.entries.length);

        for (const e of this.entries) {
            w.varInt64(e.scoreboardId);
            if (isV2168) {
                if (e.entityId !== null) {
                    w.bool(true);
                    w.varInt64(e.entityId);
                } else {
                    w.bool(false);
                }
            } else if (this.action === 0) {
                w.varInt64(e.entityId ?? 0n);
            }
        }
    }
}

registerPacket(PacketIds.SetScoreboardIdentity, SetScoreboardIdentityPacket);
