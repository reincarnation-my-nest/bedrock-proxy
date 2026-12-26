import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

const SCORE_TYPES = ['remove', 'changeplayer', 'changeentity', 'changefakeplayer'] as const;

export interface ScoreEntry {
    type: number; // 0 = remove, 1 = player, 2 = entity, 3 = fake
    scoreboardId: bigint;
    objectiveId: string;
    score: number;
    entityId: bigint;
    name: string;
}

export class SetScorePacket implements Packet {
    readonly pid = PacketIds.SetScore;
    entries: ScoreEntry[] = [];

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        this.entries = [];

        if (isV2168) {
            const count = r.varUInt();
            for (let i = 0; i !== count; i++) {
                const type = r.varUInt();
                r.string();
                const scoreboardId = r.varInt64();

                if (type === 0) {
                    const objectiveId = r.bool() ? r.string() : '';
                    this.entries.push({ type, scoreboardId, objectiveId, score: 0, entityId: 0n, name: '' });
                } else if (type === 1 || type === 2) {
                    const objectiveId = r.string();
                    const score = r.i32le();
                    const entityId = r.varInt64();
                    this.entries.push({ type, scoreboardId, objectiveId, score, entityId, name: '' });
                } else if (type === 3) {
                    const objectiveId = r.string();
                    const score = r.i32le();
                    const name = r.string();
                    this.entries.push({ type, scoreboardId, objectiveId, score, entityId: 0n, name });
                }
            }
            return;
        }

        const action = r.u8();
        const count = r.varUInt();
        for (let i = 0; i !== count; i++) {
            const scoreboardId = r.varInt64();
            const objectiveId = r.string();
            const score = r.i32le();

            if (action === 1) {
                this.entries.push({ type: 0, scoreboardId, objectiveId, score, entityId: 0n, name: '' });
            } else {
                const type = r.u8();
                let entityId = 0n;
                let name = '';
                if (type === 1 || type === 2) entityId = r.varInt64();
                else if (type === 3) name = r.string();
                this.entries.push({ type, scoreboardId, objectiveId, score, entityId, name });
            }
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        if (isV2168) {
            w.varUInt(this.entries.length);
            for (const e of this.entries) {
                w.varUInt(e.type);
                w.string(SCORE_TYPES[e.type] ?? 'remove');
                w.varInt64(e.scoreboardId);

                if (e.type === 0) {
                    if (e.objectiveId.length > 0) {
                        w.bool(true);
                        w.string(e.objectiveId);
                    } else {
                        w.bool(false);
                    }
                } else if (e.type === 1 || e.type === 2) {
                    w.string(e.objectiveId || ' ');
                    w.i32le(e.score);
                    w.varInt64(e.entityId);
                } else if (e.type === 3) {
                    w.string(e.objectiveId || ' ');
                    w.i32le(e.score);
                    w.string(e.name || ' ');
                }
            }
            return;
        }

        const isRemove = this.entries[0]?.type === 0;
        const filtered = this.entries.filter((e) => (e.type === 0) === isRemove);
        w.u8(isRemove ? 1 : 0);
        w.varUInt(filtered.length);

        for (const e of filtered) {
            w.varInt64(e.scoreboardId);
            w.string(e.objectiveId);
            w.i32le(e.score);

            if (!isRemove) {
                w.u8(e.type);
                if (e.type === 1 || e.type === 2) {
                    w.varInt64(e.entityId);
                } else if (e.type === 3) {
                    w.string(e.name);
                }
            }
        }
    }
}

registerPacket(PacketIds.SetScore, SetScorePacket);
