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
    decodeJwtClaims,
} from './protocol/login-signer.js';
import { ProtocolVersions } from './protocol/versions.js';
import { logger } from './core/logger.js';
import type { AnyConn, SessionManager } from './core/session.js';
import { adapterRegistry } from './protocol/adapters/index.js';
import { NetherNetConn } from './nethernet/conn.js';

const FE_PREFIX = Buffer.from([0xfe]);

export function bridge(
    client: AnyConn,
    server: AnyConn,
    sessions: SessionManager,
    existingKeyPair?: { privateKey: KeyObject; publicKeyDer: Buffer },
    preSignedToken?: string,
): void {
    let c2s: CompressionState = INITIAL;
    let s2c: CompressionState = INITIAL;
    const encryption = new EncryptionSession();
    const loginKey = existingKeyPair ?? generateLoginKeyPair();

    let loginRewritten = false;
    let protocol = ProtocolVersions.Latest;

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
                        sessions.updateProtocol(client.remote, protocol);
                        p.protocolVersion = ProtocolVersions.Latest;
                    }


                    if (p instanceof LoginPacket) {
                        const adapter = adapterRegistry.get(protocol);
                        const originalClaims = decodeJwtClaims<Record<string, unknown>>(p.clientDataJwt);
                        const { SkinData, SkinGeometryData, CapeData, PersonaPieces, ...cleanClaims } = originalClaims;
                        //console.log('[c-d-c]:', JSON.stringify(cleanClaims));
                        const modifiedClaims = adapter.rewriteClientDataClaims(originalClaims);

                        const { newAuthInfoJson, newClientDataJwt, nick } = rewriteLogin(
                            p.authInfoJson,
                            p.clientDataJwt,
                            modifiedClaims,
                            loginKey.privateKey,
                            loginKey.publicKeyDer,
                            preSignedToken,
                        );

                        p.protocolVersion = ProtocolVersions.Latest;
                        p.authInfoJson = newAuthInfoJson;
                        p.clientDataJwt = newClientDataJwt;

                        sessions.updateNick(client.remote, nick);
                        sessions.updateProtocol(client.remote, protocol);
                        logger.playerConnected(nick, protocol);
                        logger.debug('debug.login_rewritten', { name: nick });

                        loginRewritten = true;
                        break;
                    }
                }
            }

            const adapter = adapterRegistry.get(protocol);
            const forServer = adapter.filterC2S(packets);

            if (forServer.length > 0) {
                sendToServer(forServer, before);
            }

            c2s = newState;
        } catch (e) {
            logger.error('error.batch_c2s', { message: (e as Error).message });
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

            const adapter = adapterRegistry.get(protocol);
            const filtered = adapter.filterS2C(packets);

            const nick = sessions.get(client.remote)?.displayName ?? 'Unknown';
            const forClient: Packet[] = [];

            for (const p of filtered) {
                if (p instanceof ServerToClientHandshakePacket) {
                    sendToServer([new ClientToServerHandshakePacket()], c2s);
                    continue;
                }

                forClient.push(p);
            }

            const transformed = adapter.transformS2C(forClient);

            if (transformed.length > 0) {
                client.write(encodeBatch(transformed, before, protocol));
            }

            s2c = newState;
        } catch (e) {
            logger.error('error.batch_s2c', { message: (e as Error).message });
            server.close('protocol error');
        }
    });

    client.on('close', () => server.close('client closed'));
    server.on('close', () => client.close('server closed'));

    if (client.closed) server.close('client closed');
    if (server.closed) client.close('server closed');
}
