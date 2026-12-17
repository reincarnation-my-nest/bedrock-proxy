import { Listener } from './raknet/listener.js';
import { dial, pingServer } from './raknet/dialer.js';
import { bridge } from './proxy.js';
import { loadConfig } from './core/config.js';
import { initI18n } from './core/i18n.js';
import { logger, setDebugMode } from './core/logger.js';
import { sessionManager } from './core/session.js';
import { registry, registerAllCommands } from './core/commands/index.js';
import type { CommandContext } from './core/commands/index.js';

const FALLBACK_MOTD = 'MCPE;Dedicated Server;1001;1.26.30;0;10;11899267420725131571;Bedrock level;Survival;1;19132;19133;0;1;1;';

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

    listener.setMOTD(FALLBACK_MOTD);
    await listener.listen();

    logger.info('proxy.listening', { address: `127.0.0.1:${listener.port}` });

    const refreshMotd = async () => {
        try {
            const { motd } = await pingServer(config.targetHost, config.targetPort, 2500);
            listener.setMOTD(rewriteMotd(motd, listener.guid, listener.port));
        } catch { /* nothing to do */ }
    };

    await refreshMotd();
    const motdTimer = setInterval(refreshMotd, 5000);

    listener.on('connection', (client) => {
        const who = `${client.remote.address}:${client.remote.port}`;

        sessionManager.create(client.remote, 975, client);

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

        dial(config.targetHost, config.targetPort, { signal: abort.signal })
            .then((server) => {
                logger.info('proxy.target_connected', { rtt: server.rttMs.toFixed(0) });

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

                bridge(client, server, sessionManager);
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
    });

    process.once('SIGINT', () => {
        logger.info('proxy.stopping');
        clearInterval(motdTimer);
        listener.close();
        setTimeout(() => process.exit(0), 300);
    });
}

main().catch((e) => {
    logger.error('proxy.fatal', { message: e instanceof Error ? e.message : String(e) });
    process.exit(1);
});
