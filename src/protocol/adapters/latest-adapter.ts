import type { Packet } from '../packets/packet.js';
import type { ProtocolAdapter } from './adapter.js';
import { ProtocolVersions } from '../versions.js';

export class LatestAdapter implements ProtocolAdapter {
    readonly supportedProtocols = [ProtocolVersions.Latest];

    filterC2S(packets: Packet[]): Packet[] {
        return packets;
    }

    filterS2C(packets: Packet[]): Packet[] {
        return packets;
    }

    transformS2C(packets: Packet[]): Packet[] {
        return packets;
    }

    rewriteClientDataClaims(claims: Record<string, unknown>): Record<string, unknown> {
        return claims;
    }
}
