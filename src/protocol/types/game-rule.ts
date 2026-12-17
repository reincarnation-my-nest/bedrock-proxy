import type { BinaryReader, BinaryWriter } from '../binary.js';
import { ProtocolVersions } from '../versions.js';

export type GameRuleValue = null | boolean | number;

export interface GameRule {
    name: string;
    canBeModifiedByPlayer: boolean;
    type: number;
    value: GameRuleValue;
}

export function readGameRules(r: BinaryReader, protocol: number): GameRule[] {
    const count = r.varUInt();
    const rules: GameRule[] = [];
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

    for (let i = 0; i < count; i++) {
        const name = r.string();
        const canBeModifiedByPlayer = r.bool();
        const type = r.varUInt();
        let value: GameRuleValue = null;

        switch (type) {
            case 0:
                value = null;
                break;
            case 1:
                value = r.bool();
                break;
            case 2:
                value = isV2168 ? r.u32le() : r.varUInt();
                break;
            case 3:
                value = r.f32le();
                break;
            default:
                throw new Error(`Unknown GameRule type: ${type} (${name})`);
        }

        rules.push({ name, canBeModifiedByPlayer, type, value });
    }

    return rules;
}

export function writeGameRules(w: BinaryWriter, rules: GameRule[], protocol: number): void {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    w.varUInt(rules.length);

    for (const rule of rules) {
        w.string(rule.name);
        w.bool(rule.canBeModifiedByPlayer);
        w.varUInt(rule.type);

        switch (rule.type) {
            case 0:
                break;
            case 1:
                w.bool(Boolean(rule.value));
                break;
            case 2:
                if (isV2168) {
                    w.u32le(Number(rule.value) >>> 0);
                } else {
                    w.varUInt(Number(rule.value) >>> 0);
                }
                break;
            case 3:
                w.f32le(Number(rule.value));
                break;
        }
    }
}
