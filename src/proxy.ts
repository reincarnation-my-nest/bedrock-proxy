import type { Conn } from './raknet/conn.js';
import {
    isBatch,
    decodeBatch,
    encodeBatch,
    INITIAL,
    type CompressionState,
} from './protocol/batch.js';
import {
    ServerToClientHandshakePacket,
    ClientToServerHandshakePacket,
    LoginPacket,
    type Packet,
    RequestNetworkSettingsPacket,
} from './protocol/packets/index.js';
import { EncryptionSession } from './protocol/encryption.js';
import {
    generateLoginKeyPair,
    rewriteLogin,
} from './protocol/login-signer.js';
import { ProtocolVersions } from './protocol/versions.js';

const FE_PREFIX = Buffer.from([0xfe]);

export function bridge(client: Conn, server: Conn): void {
    let c2s: CompressionState = INITIAL;
    let s2c: CompressionState = INITIAL;
    const encryption = new EncryptionSession();

    const loginKey = generateLoginKeyPair();
    let loginRewritten = false;

    let protocol = 975;

    const sendToServer = (packets: Packet[], state: CompressionState): void => {
        let buf = encodeBatch(packets, state, ProtocolVersions.Latest);
        if (encryption.active) {
            const encrypted = encryption.encryptBatch(buf.subarray(1));
            buf = Buffer.concat([FE_PREFIX, encrypted]);
        }
        server.write(buf);
    };

    const receiveFromServer = (raw: Buffer): Buffer => {
        if (!encryption.active) return raw;
        const decrypted = encryption.decryptBatch(raw.subarray(1));
        return Buffer.concat([FE_PREFIX, decrypted]);
    };

    client.on('data', (raw: Buffer) => {
        if (!isBatch(raw)) {
            server.write(raw);
            return;
        }
        try {
            const before = c2s;
            const { packets, newState } = decodeBatch(raw, before, protocol);

            if (!loginRewritten) {
                for (const p of packets) {
                    if (p instanceof RequestNetworkSettingsPacket) {
                        protocol = p.protocolVersion;
                        p.protocolVersion = ProtocolVersions.Latest;
                    }
                    if (p instanceof LoginPacket) {
                        const { newAuthInfoJson, newClientDataJwt } = rewriteLogin(
                            p.protocolVersion,
                            p.authInfoJson,
                            p.clientDataJwt,
                            loginKey.privateKey,
                            loginKey.publicKeyDer,
                        );
                        p.protocolVersion = ProtocolVersions.Latest;
                        p.authInfoJson = newAuthInfoJson;
                        p.clientDataJwt = newClientDataJwt;
                        loginRewritten = true;
                        console.log('[proxy] login rewritten');
                        break;
                    }
                }
            }

            sendToServer(packets, before);
            c2s = newState;
        } catch (e) {
            console.warn('[c2s] batch error:', (e as Error).message);
            client.close('protocol error');
        }
    });

    server.on('data', (raw: Buffer) => {
        if (!isBatch(raw)) {
            client.write(raw);
            return;
        }
        try {
            const before = s2c;
            const data = receiveFromServer(raw);
            const { packets, newState } = decodeBatch(data, before, ProtocolVersions.Latest);

            const forClient: Packet[] = [];
            for (const p of packets) {
                if (p instanceof ServerToClientHandshakePacket && !encryption.active) {
                    encryption.onHandshake(p.jwt, loginKey.privateKey);
                    sendToServer([new ClientToServerHandshakePacket()], c2s);
                    console.log('[proxy] encryption active');
                    continue;
                }
                forClient.push(p);
            }

            if (forClient.length > 0) {
                client.write(encodeBatch(forClient, before, protocol));
            }
            s2c = newState;
        } catch (e) {
            console.warn('[s2c] batch error:', (e as Error).message);
            server.close('protocol error');
        }
    });

    client.on('close', () => server.close('client closed'));
    server.on('close', () => client.close('server closed'));
    if (client.closed) server.close('client closed');
    if (server.closed) client.close('server closed');
}
