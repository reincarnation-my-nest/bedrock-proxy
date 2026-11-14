import type { Conn } from './raknet/conn.js';
import {
    isBatch, decodeBatch, encodeBatch, INITIAL, algoName,
    type CompressionState,
} from './protocol/batch.js';
import {
    NetworkSettingsPacket, RequestNetworkSettingsPacket, RawPacket, type Packet,
} from './protocol/packets/index.js';

function summarize(packets: Packet[]): string {
    return packets.map((p) => {
        const size = p instanceof RawPacket ? p.payload.length : 'typed';
        return `0x${p.pid.toString(16)}(${size})`;
    }).join(' ');
} // for logs ...

function stateTag(s: CompressionState): string {
    return s.enabled ? `env/${algoName(s.algorithm)}/${s.threshold}` : 'off';
}

export function bridge(client: Conn, server: Conn): void {
    let c2s: CompressionState = INITIAL;
    let s2c: CompressionState = INITIAL;

    client.on('data', (data: Buffer) => {
        if (!isBatch(data)) { server.write(data); return; }
        try {
            const before = c2s;
            const { packets, newState } = decodeBatch(data, before);
            console.log(`[c2s] ${stateTag(before)} ${packets.length}pkt ${summarize(packets)}`);

            server.write(encodeBatch(packets, before));

            if (packets.some((p) => p instanceof RequestNetworkSettingsPacket) && !before.enabled) {
                console.log(`[c2s] RequestNetworkSettings → envelope on (defaults)`);
            }
            c2s = newState;
        } catch (e) {
            console.warn('[c2s] batch error:', (e as Error).message,
                'head:', data.subarray(0, 24).toString('hex'));
            client.close('protocol error');
        }
    });

    server.on('data', (data: Buffer) => {
        if (!isBatch(data)) { client.write(data); return; }
        try {
            const before = s2c;
            const { packets, newState } = decodeBatch(data, before);
            console.log(`[s2c] ${stateTag(before)} ${packets.length}pkt ${summarize(packets)}`);

            client.write(encodeBatch(packets, before));

            let settingsSeen = false;
            for (const p of packets) {
                if (p instanceof NetworkSettingsPacket) {
                    const next: CompressionState = {
                        enabled: true,
                        threshold: p.compressionThreshold,
                        algorithm: p.compressionAlgorithm,
                    };
                    c2s = { ...next };
                    s2c = { ...next };
                    console.log(
                        `[compression] threshold=${p.compressionThreshold} ` +
                        `algorithm=${algoName(p.compressionAlgorithm)}`,
                    );
                    settingsSeen = true;
                    break;
                }
            }
            if (!settingsSeen) s2c = newState;
        } catch (e) {
            console.warn('[s2c] batch error:', (e as Error).message,
                'head:', data.subarray(0, 24).toString('hex'));
            server.close('protocol error');
        }
    });

    client.on('close', () => server.close('client closed'));
    server.on('close', () => client.close('server closed'));
    if (client.closed) server.close('client closed');
    if (server.closed) client.close('server closed');
}
