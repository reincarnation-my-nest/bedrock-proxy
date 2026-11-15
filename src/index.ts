import { Listener } from './raknet/listener.js';
import { dial, pingServer } from './raknet/dialer.js';
import { bridge } from './proxy.js';

const TARGET_HOST = process.env.TARGET_HOST ?? '127.0.0.1';
const TARGET_PORT = Number(process.env.TARGET_PORT ?? 19132);
const LISTEN_PORT = Number(process.env.LISTEN_PORT ?? 19133);
const FALLBACK_MOTD = 'MCPE;Dedicated Server;975;1.26.20;0;10;11899267420725131571;Bedrock level;Survival;1;19132;19133;0;1;1;';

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
    const listener = new Listener(LISTEN_PORT);
    listener.on('warning', (e) => console.warn('[!]', e instanceof Error ? e.message : e));
    listener.setMOTD(FALLBACK_MOTD);
    await listener.listen();
    console.log(`[*] Listening on UDP ${listener.port} -> ${TARGET_HOST}:${TARGET_PORT}`);

    const refreshMotd = async () => {
        try {
            const { motd } = await pingServer(TARGET_HOST, TARGET_PORT, 2500);
            listener.setMOTD(rewriteMotd(motd, listener.guid, listener.port));
        } catch { /* nothing to do */ }
    };
    await refreshMotd();
    const motdTimer = setInterval(refreshMotd, 5000);

    listener.on('connection', (client) => {
        const who = `${client.remote.address}:${client.remote.port}`;
        console.log(`[+] Client connected: ${who}`);
        client.on('warning', (e: unknown) => console.warn(`[!] ${who}:`, e instanceof Error ? e.message : e));

        const abort = new AbortController();
        client.once('close', (reason: string) => { abort.abort(); console.log(`[-] Client ${who} closed: ${reason}`); });

        dial(TARGET_HOST, TARGET_PORT, { signal: abort.signal })
            .then((server) => {
                console.log(`[+] ${who}: connected to target (rtt ${server.rttMs.toFixed(0)} ms)`);
                server.on('warning', (e: unknown) => console.warn(`[!] target for ${who}:`, e instanceof Error ? e.message : e));
                server.once('close', (reason: string) => console.log(`[-] Target for ${who} closed: ${reason}`));
                bridge(client, server);
            })
            .catch((e) => {
                if (!client.closed) console.error(`[-] ${who}: failed to connect to target:`, e instanceof Error ? e.message : e);
                client.close('target unavailable');
            });
    });

    process.once('SIGINT', () => { clearInterval(motdTimer); listener.close(); setTimeout(() => process.exit(0), 300); });
}

main().catch((e) => { console.error(e); process.exit(1); });
