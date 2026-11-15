import type { Packet } from '../packets/packet.js';

export interface ProtocolAdapter {
    readonly supportedProtocols: number[];

    filterC2S(packets: Packet[]): Packet[];
    filterS2C(packets: Packet[]): Packet[];
    transformS2C(packets: Packet[]): Packet[];

    rewriteClientDataClaims(claims: Record<string, unknown>): Record<string, unknown>;
}
