import { Listener } from './raknet/listener.js';
import { pingServer } from './raknet/dialer.js';
import { bridge } from './proxy.js';
import { loadConfig } from './core/config.js';
import { initI18n } from './core/i18n.js';
import { logger, setDebugMode } from './core/logger.js';
import { sessionManager, type AnyConn } from './core/session.js';
import { registry, registerAllCommands } from './core/commands/index.js';
import type { CommandContext } from './core/commands/index.js';
import { NetherNetConn } from './nethernet/conn.js';
import { NetherNetListener } from './nethernet/listener.js';
import { ProtocolVersions } from './protocol/versions.js';
import { createSelfTokenFromSdp, generateLoginKeyPair } from './protocol/login-signer.js';

const FALLBACK_MOTD = 'MCPE;Dedicated Server;2168;1.26.60;0;10;11899267420725131571;Bedrock level;Survival;1;19133;19133;0;';

function rewriteMotd(raw: string, guid: bigint, port: number): string {
    const p = raw.split(';');
    if (p[0] === 'MCPE' && p.length >= 12) {
        p[6] = guid.toString();
        p[10] = String(port);
        p[11] = String(port);
    }
    return p.join(';');
}

async function main() {
    const config = loadConfig();
    initI18n(config.language);
    setDebugMode(config.debugMode);

    logger.info('proxy.starting');

    registerAllCommands();
    const cmdCtx: CommandContext = { sessions: sessionManager };

    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk: string) => {
        for (const line of chunk.split('\n')) {
            if (line.trim()) registry.handle(line, cmdCtx);
        }
    });

    const listener = new Listener(config.listenPort);
    listener.on('warning', (e) => {
        logger.warn('proxy.warning', { message: e instanceof Error ? e.message : String(e) });
    });

    listener.setMOTD(rewriteMotd(FALLBACK_MOTD, listener.guid, listener.port));
    await listener.listen();

    const netherListener = new NetherNetListener(config.listenPort);
    await netherListener.listen();

    logger.info('proxy.listening', { address: `127.0.0.1:${listener.port}` });

    const refreshMotd = async () => {
        try {
            const res = await fetch(`http://${config.targetHost}:${config.targetPort}/v1/join`, {
                signal: AbortSignal.timeout(2500),
            });
            if (res.ok) {
                const s = (await res.json()) as Record<string, unknown>;
                const name = String(s.name ?? s.serverName ?? 'Dedicated Server');
                const players = Number(s.players ?? s.playerCount ?? 0);
                const maxPlayers = Number(s.maxPlayers ?? s.maxPlayerCount ?? 10);
                const level = String(s.level ?? s.worldName ?? 'Bedrock level');
                const gameType = Number(s.gameType ?? 0);
                const gt = gameType === 1 ? 'Creative' : gameType === 2 ? 'Adventure' : 'Survival';

                const motdGameType = gameType === 1 ? 2 : gameType === 2 ? 3 : 1;

                listener.setMOTD(
                    `MCPE;${name};${ProtocolVersions.Protocol1_26_60};1.26.60;${players};${maxPlayers};${listener.guid};${level};${gt};${motdGameType};${listener.port};${listener.port};`,
                );


                netherListener.setStatus({
                    ...s,
                    protocol: ProtocolVersions.Latest,
                    version: '1.26.60',
                });
                return;
            }
        } catch {
            /* fallback to RakNet */
        }

        try {
            const { motd } = await pingServer(config.targetHost, config.targetPort, 2500);
            listener.setMOTD(rewriteMotd(motd, listener.guid, listener.port));
        } catch {
            /* nothing to do */
        }
    };

    await refreshMotd();
    const motdTimer = setInterval(refreshMotd, 5000);

    const handleClient = (client: AnyConn, transport: 'RakNet' | 'NetherNet') => {
        const who = `${client.remote.address}:${client.remote.port}`;
        sessionManager.create(client.remote, ProtocolVersions.Latest, client);

        const abort = new AbortController();

        client.on('warning', (e: unknown) => {
            logger.warn('proxy.client_warning', {
                who,
                message: e instanceof Error ? e.message : String(e),
            });
        });

        client.once('close', (reason: string) => {
            abort.abort();
            const session = sessionManager.get(client.remote);
            const name = session?.displayName ?? who;
            logger.playerDisconnected(name, 'client');
            logger.debug('proxy.client_closed', { name, reason });

            setTimeout(() => {
                if (sessionManager.get(client.remote)) {
                    sessionManager.remove(client.remote);
                }
            }, 10000);
        });

        const loginKey = generateLoginKeyPair();
        const offerSdp = 'offerSdp' in client ? (client as { offerSdp?: string }).offerSdp : undefined;
        const sharedToken = offerSdp
            ? createSelfTokenFromSdp(offerSdp, loginKey.privateKey, loginKey.publicKeyDer)
            : undefined;

        NetherNetConn.dial(config.targetHost, config.targetPort, loginKey, sharedToken)
            .then((server) => {
                logger.info('proxy.target_connected', { rtt: '0' });

                server.on('warning', (e: unknown) => {
                    logger.warn('proxy.target_warning', {
                        who,
                        message: e instanceof Error ? e.message : String(e),
                    });
                });

                server.once('close', (reason: string) => {
                    const session = sessionManager.get(client.remote);
                    const name = session?.displayName ?? who;
                    logger.playerDisconnected(name, 'server');
                    logger.debug('proxy.target_closed', { name, reason });
                    sessionManager.remove(client.remote);
                });

                bridge(client, server, sessionManager, loginKey, sharedToken);
            })
            .catch((e) => {
                if (!client.closed) {
                    logger.error('proxy.target_failed', {
                        reason: e instanceof Error ? e.message : String(e),
                    });
                }
                client.close('target unavailable');
                sessionManager.remove(client.remote);
            });
    };

    listener.on('connection', (client) => handleClient(client, 'RakNet'));
    netherListener.on('connection', (client) => handleClient(client, 'NetherNet'));

    process.once('SIGINT', () => {
        logger.info('proxy.stopping');
        clearInterval(motdTimer);
        listener.close();
        netherListener.close();
        setTimeout(() => process.exit(0), 300);
    });
}

main().catch((e) => {
    logger.error('proxy.fatal', { message: e instanceof Error ? e.message : String(e) });
    process.exit(1);
});
