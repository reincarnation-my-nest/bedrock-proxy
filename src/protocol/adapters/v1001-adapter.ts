import type { Packet } from '../packets/packet.js';
import type { ProtocolAdapter } from './adapter.js';
import { ProtocolVersions } from '../versions.js';
import { UpdatePlayerGameTypePacket } from '../packets/update-player-game-type.js';
import { SetPlayerGameTypePacket } from '../packets/set-player-game-type.js';

export class V1001Adapter implements ProtocolAdapter {
    readonly supportedProtocols = [ProtocolVersions.Protocol1_26_30];

    filterC2S(packets: Packet[]): Packet[] {
        return packets;
    }

    filterS2C(packets: Packet[]): Packet[] {
        return packets.filter((p) => {
            if (
                p.pid === 198 ||
                p.pid === 314 ||
                p.pid === 351 ||
                p.pid === 352 ||
                p.pid === 353 ||
                p.pid === 355 ||
                p.pid === 357 ||
                p.pid === 359
            ) {
                return false;
            }
            return true;
        });
    }

    transformS2C(packets: Packet[]): Packet[] {
        const result: Packet[] = [];
        for (const p of packets) {
            result.push(p);

            if (p instanceof UpdatePlayerGameTypePacket) {
                const targetGamemode = p.gamemode === 5 ? 0 : p.gamemode;
                result.push(new SetPlayerGameTypePacket(targetGamemode));
            }
        }
        return result;
    }

    rewriteClientDataClaims(claims: Record<string, unknown>): Record<string, unknown> {
        return claims;
    }
}
