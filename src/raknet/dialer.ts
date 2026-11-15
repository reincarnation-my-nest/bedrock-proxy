import * as dgram from "node:dgram";
import * as dns from "node:dns";
import { isIPv6 } from "node:net";
import { Conn, MAX_MTU } from "./conn.js";
import { Address } from "./address.js";
import { randomGuid } from "./binary.js";
import * as ID from "./message-ids.js";
import {
    OpenConnectionRequest1,
    OpenConnectionReply1,
    OpenConnectionRequest2,
    OpenConnectionReply2,
    UnconnectedPing,
    UnconnectedPong,
} from "./messages.js";

export interface DialOptions {
    timeoutMs?: number;
    mtus?: number[];
    connTimeoutMs?: number;
    signal?: AbortSignal;
}

const RETRY_MS = 400;

const OFFLINE_ERRORS: Record<number, string> = {
    [ID.ID_INCOMPATIBLE_PROTOCOL_VERSION]:
        "incompatible RakNet protocol version",
    [ID.ID_ALREADY_CONNECTED]: "already connected",
    [ID.ID_NO_FREE_INCOMING_CONNECTIONS]: "server is full",
    [ID.ID_CONNECTION_BANNED]: "connection banned",
    [ID.ID_IP_RECENTLY_CONNECTED]: "IP recently connected (rate limited)",
};

async function resolveHost(host: string): Promise<dns.LookupAddress> {
    try {
        return await dns.promises.lookup(host, { family: 4 });
    } catch {
        return await dns.promises.lookup(host);
    }
}

export async function dial(
    host: string,
    port: number,
    opts: DialOptions = {},
): Promise<Conn> {
    opts.signal?.throwIfAborted();
    const timeoutMs = opts.timeoutMs ?? 10_000;
    const mtus = (opts.mtus ?? [MAX_MTU, 1200, 576]).filter(
        (m) => m >= 576 || m === opts.mtus?.[0],
    );
    const target = await resolveHost(host);
    opts.signal?.throwIfAborted();

    const socket = dgram.createSocket(isIPv6(target.address) ? "udp6" : "udp4");
    const guid = randomGuid();
    const serverAddr = Address.of(target.address, port);

    return new Promise<Conn>((resolve, reject) => {
        let settled = false;
        let conn: Conn | undefined;
        let stage: "req1" | "req2" | "connect" = "req1";
        let mtuIdx = 0,
            attempts = 0,
            negotiatedMtu = 0;
        let security = false,
            cookie = 0;

        const overall = setTimeout(
            () =>
                fail(
                    new Error(
                        `RakNet: timeout connecting to ${host}:${port} (stage ${stage})`,
                    ),
                ),
            timeoutMs,
        );
        const retry = setInterval(() => {
            if (stage === "req1") sendReq1();
            else if (stage === "req2") sendReq2();
        }, RETRY_MS);

        const cleanup = () => {
            clearTimeout(overall);
            clearInterval(retry);
            opts.signal?.removeEventListener("abort", onAbort);
        };
        const fail = (err: Error) => {
            if (settled) return;
            settled = true;
            cleanup();
            conn?.destroy("dial failed");
            try {
                socket.close();
            } catch {
                /* already closed? */
            }
            reject(err);
        };
        const onAbort = () => fail(new Error("RakNet: dial aborted"));
        opts.signal?.addEventListener("abort", onAbort, { once: true });

        const send = (b: Buffer) => {
            try {
                socket.send(b, port, target.address, () => {});
            } catch {
                /* закрыт */
            }
        };

        function sendReq1() {
            if (attempts >= 3) {
                attempts = 0;
                mtuIdx++;
            }
            if (mtuIdx >= mtus.length)
                return fail(
                    new Error("RakNet: no reply to OpenConnectionRequest1"),
                );
            attempts++;
            const r = new OpenConnectionRequest1();
            r.mtu = mtus[mtuIdx];
            send(r.marshal());
        }

        function sendReq2() {
            if (++attempts > 6)
                return fail(
                    new Error("RakNet: no reply to OpenConnectionRequest2"),
                );
            const r = new OpenConnectionRequest2();
            r.serverAddress = serverAddr;
            r.mtu = negotiatedMtu;
            r.clientGUID = guid;
            r.serverHasSecurity = security;
            r.cookie = cookie;
            send(r.marshal());
        }

        socket.on("error", (e) => {
            if (!settled) fail(e);
            else conn?.destroy(`socket error: ${e.message}`);
        });

        socket.on("message", (msg, rinfo) => {
            if (
                rinfo.port !== port ||
                rinfo.address !== target.address ||
                msg.length === 0
            )
                return;
            if (conn) {
                conn.receive(msg);
                return;
            }
            if (settled) return;
            try {
                const id = msg[0];
                if (id === ID.ID_OPEN_CONNECTION_REPLY_1 && stage === "req1") {
                    const rep = OpenConnectionReply1.unmarshal(msg);
                    negotiatedMtu = Math.min(rep.mtu, mtus[mtuIdx], MAX_MTU);
                    security = rep.serverHasSecurity;
                    cookie = rep.cookie;
                    stage = "req2";
                    attempts = 0;
                    sendReq2();
                } else if (
                    id === ID.ID_OPEN_CONNECTION_REPLY_2 &&
                    stage === "req2"
                ) {
                    const rep = OpenConnectionReply2.unmarshal(msg);
                    stage = "connect";
                    conn = new Conn(
                        socket,
                        { address: target.address, port },
                        Math.min(rep.mtu, negotiatedMtu),
                        {
                            role: "client",
                            ownsSocket: true,
                            timeoutMs: opts.connTimeoutMs,
                        },
                    );
                    conn.once("connected", () => {
                        if (settled) return;
                        settled = true;
                        cleanup();
                        resolve(conn!);
                    });
                    conn.once("close", (reason) =>
                        fail(
                            new Error(
                                `RakNet: closed during handshake (${reason})`,
                            ),
                        ),
                    );
                    conn.connect(guid);
                } else if (OFFLINE_ERRORS[id]) {
                    fail(new Error(`RakNet: ${OFFLINE_ERRORS[id]}`));
                }
            } catch (e) {
                fail(e as Error);
            }
        });

        sendReq1();
    });
}

export async function pingServer(
    host: string,
    port: number,
    timeoutMs = 3000,
): Promise<{ motd: string; guid: bigint; latencyMs: number }> {
    const target = await resolveHost(host);
    const socket = dgram.createSocket(isIPv6(target.address) ? "udp6" : "udp4");
    return new Promise((resolve, reject) => {
        const started = Date.now();
        const ping = new UnconnectedPing();
        ping.pingTime = BigInt(started);
        ping.clientGUID = randomGuid();
        const send = () => {
            try {
                socket.send(ping.marshal(), port, target.address, () => {});
            } catch {
                /* already closed */
            }
        };

        const done = (
            err: Error | null,
            res?: { motd: string; guid: bigint; latencyMs: number },
        ) => {
            clearTimeout(timer);
            clearInterval(timerRetry);
            try {
                socket.close();
            } catch {
                /* already closed? */
            }
            if (err) reject(err);
            else resolve(res!);
        };
        const timer = setTimeout(
            () => done(new Error("RakNet: ping timeout")),
            timeoutMs,
        );
        const timerRetry = setInterval(send, 500);

        socket.on("error", (e) => done(e));
        socket.on("message", (msg, rinfo) => {
            if (
                msg[0] !== ID.ID_UNCONNECTED_PONG ||
                rinfo.port !== port ||
                rinfo.address !== target.address
            )
                return;
            try {
                const pong = UnconnectedPong.unmarshal(msg);
                done(null, {
                    motd: pong.data.toString("utf8"),
                    guid: pong.serverGUID,
                    latencyMs: Date.now() - started,
                });
            } catch (e) {
                done(e as Error);
            }
        });
        send();
    });
}
