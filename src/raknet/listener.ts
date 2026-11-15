import { EventEmitter } from "node:events";
import * as dgram from "node:dgram";
import { Conn, MIN_MTU, MAX_MTU } from "./conn.js";
import { Address } from "./address.js";
import { randomGuid } from "./binary.js";
import * as ID from "./message-ids.js";
import {
    UnconnectedPing,
    UnconnectedPong,
    OpenConnectionRequest1,
    OpenConnectionReply1,
    OpenConnectionRequest2,
    OpenConnectionReply2,
    marshalIncompatibleProtocol,
    marshalOffline,
} from "./messages.js";

export interface ListenerOptions {
    host?: string;
    maxConnections?: number;
    connTimeoutMs?: number;
}

export class Listener extends EventEmitter {
    readonly guid = randomGuid();
    private socket = dgram.createSocket("udp4");
    private motd: Buffer = Buffer.from(
        "MCPE;Bedrock Proxy;0;1.0.0;0;100;0;Proxy;Survival;1;19132;19133;",
    );
    private connections = new Map<string, Conn>();
    private readonly host?: string;
    private readonly maxConnections: number;
    private readonly connTimeoutMs?: number;

    constructor(
        public port: number,
        opts: ListenerOptions = {},
    ) {
        super();
        this.host = opts.host;
        this.maxConnections = opts.maxConnections ?? 1000;
        this.connTimeoutMs = opts.connTimeoutMs;
    }

    listen(): Promise<void> {
        return new Promise((resolve, reject) => {
            const onError = (e: Error) => reject(e);
            this.socket.once("error", onError);
            this.socket.on("message", (msg, rinfo) => this.handle(msg, rinfo));
            this.socket.bind(this.port, this.host, () => {
                this.socket.off("error", onError);
                this.socket.on("error", (e) => this.emit("warning", e));
                this.port = this.socket.address().port;
                resolve();
            });
        });
    }

    close(): void {
        for (const c of [...this.connections.values()])
            c.close("listener closed");
        try {
            this.socket.close();
        } catch {
            /* уже закрыт */
        }
    }

    setMOTD(data: Buffer | string): void {
        this.motd = typeof data === "string" ? Buffer.from(data) : data;
    }

    get connectionCount(): number {
        return this.connections.size;
    }

    private send(buf: Buffer, rinfo: dgram.RemoteInfo): void {
        try {
            this.socket.send(buf, rinfo.port, rinfo.address, () => {});
        } catch {
            /* закрыт */
        }
    }

    private handle(buf: Buffer, rinfo: dgram.RemoteInfo): void {
        if (buf.length === 0) return;
        const id = buf[0];
        const key = `${rinfo.address}:${rinfo.port}`;

        if (id & 0x80) {
            this.connections.get(key)?.receive(buf);
            return;
        }

        try {
            switch (id) {
                case ID.ID_UNCONNECTED_PING:
                case ID.ID_UNCONNECTED_PING_OPEN_CONNECTIONS: {
                    const ping = UnconnectedPing.unmarshal(buf);
                    const pong = new UnconnectedPong();
                    pong.pingTime = ping.pingTime;
                    pong.serverGUID = this.guid;
                    pong.data = this.motd;
                    this.send(pong.marshal(), rinfo);
                    break;
                }
                case ID.ID_OPEN_CONNECTION_REQUEST_1: {
                    const req = OpenConnectionRequest1.unmarshal(buf);
                    if (req.protocol !== ID.RAKNET_PROTOCOL) {
                        this.send(
                            marshalIncompatibleProtocol(
                                ID.RAKNET_PROTOCOL,
                                this.guid,
                            ),
                            rinfo,
                        );
                        break;
                    }
                    if (req.mtu < MIN_MTU) break;
                    const rep = new OpenConnectionReply1();
                    rep.serverGUID = this.guid;
                    rep.mtu = Math.min(req.mtu, MAX_MTU);
                    this.send(rep.marshal(), rinfo);
                    break;
                }
                case ID.ID_OPEN_CONNECTION_REQUEST_2:
                    this.onRequest2(buf, rinfo, key);
                    break;
            }
        } catch (e) {
            this.emit("warning", e);
        }
    }

    private onRequest2(
        buf: Buffer,
        rinfo: dgram.RemoteInfo,
        key: string,
    ): void {
        const req = OpenConnectionRequest2.unmarshal(buf, false);
        if (req.mtu < MIN_MTU) return;
        const mtu = Math.min(req.mtu, MAX_MTU);

        const existing = this.connections.get(key);
        const duplicate =
            existing !== undefined &&
            !existing.disposed &&
            existing.remoteGuid === req.clientGUID;

        if (
            !duplicate &&
            !existing &&
            this.connections.size >= this.maxConnections
        ) {
            this.send(
                marshalOffline(ID.ID_NO_FREE_INCOMING_CONNECTIONS, this.guid),
                rinfo,
            );
            return;
        }

        const rep = new OpenConnectionReply2();
        rep.serverGUID = this.guid;
        rep.clientAddress = Address.of(rinfo.address, rinfo.port);
        rep.mtu = mtu;
        this.send(rep.marshal(), rinfo);

        if (duplicate) return;

        existing?.destroy("replaced by new connection");

        const conn = new Conn(
            this.socket,
            { address: rinfo.address, port: rinfo.port },
            mtu,
            {
                role: "server",
                remoteGuid: req.clientGUID,
                timeoutMs: this.connTimeoutMs,
            },
        );
        this.connections.set(key, conn);
        conn.on("warning", (e: unknown) => this.emit("warning", e));
        conn.once("connected", () => this.emit("connection", conn));
        conn.once("dispose", () => {
            if (this.connections.get(key) === conn)
                this.connections.delete(key);
        });
    }
}
