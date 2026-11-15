import { EventEmitter } from "node:events";
import type * as dgram from "node:dgram";
import { isIPv6 } from "node:net";
import { performance } from "node:perf_hooks";
import { Reader, Writer } from "./binary.js";
import {
    Frame,
    Reliability,
    isReliable,
    isOrdered,
    isSequenced,
    frameHeaderSize,
    chunk,
    BITFLAG_DATAGRAM,
    BITFLAG_ACK,
    BITFLAG_NACK,
    MAX_SPLIT_COUNT,
} from "./packet.js";
import { Acknowledgement } from "./acknowledge.js";
import {
    ReceiveWindow,
    IndexWindow,
    OrderedChannel,
    SequencedChannel,
    RttEstimator,
    Congestion,
} from "./queues.js";
import * as ID from "./message-ids.js";
import { Address } from "./address.js";
import {
    ConnectionRequest,
    ConnectionRequestAccepted,
    NewIncomingConnection,
} from "./messages.js";

export interface Endpoint {
    address: string;
    port: number;
}
export type Role = "server" | "client";

export interface ConnOptions {
    role?: Role;
    ownsSocket?: boolean; // destroy socket when connection destroyed
    timeoutMs?: number;
    remoteGuid?: bigint;
}

interface InFlight {
    frames: Frame[];
    sentAt: number;
    tries: number;
}
interface SplitEntry {
    parts: (Buffer | undefined)[];
    received: number;
    bytes: number;
    createdAt: number;
}

const TICK_MS = 10;
const PING_INTERVAL_MS = 2000;
const DEFAULT_TIMEOUT_MS = 10_000;
const LINGER_MS = 1500;
const SPLIT_TTL_MS = 30_000;
const MAX_CONCURRENT_SPLITS = 64;
const MAX_SPLIT_BYTES = 32 * 1024 * 1024;
const MAX_BACKLOG_BYTES = 8 * 1024 * 1024;
const CHANNELS = 32;
export const MIN_MTU = 400;
export const MAX_MTU = 1492;

const noop = () => {};

export class Conn extends EventEmitter {
    readonly role: Role;
    readonly remoteGuid: bigint | undefined;
    handshakeComplete = false;
    closed = false;
    disposed = false;

    private seq = 0;
    private messageIndex = 0;
    private splitId = 0;
    private orderWrite = new Array<number>(CHANNELS).fill(0);
    private seqWrite = new Array<number>(CHANNELS).fill(0);
    private sendQueue: Frame[] = [];
    private resendQueue: Frame[] = [];
    private inflight = new Map<number, InFlight>();
    private rtt = new RttEstimator();
    private cc = new Congestion();
    private flushScheduled = false;

    private window = new ReceiveWindow();
    private reliableWindow = new IndexWindow();
    private ordered = new Map<number, OrderedChannel>();
    private sequenced = new Map<number, SequencedChannel>();
    private splits = new Map<number, SplitEntry>();
    private splitBytes = 0;
    private ackQueue: number[] = [];

    private backlog: Buffer[] = [];
    private backlogBytes = 0;

    private readonly ticker: NodeJS.Timeout;
    private ticks = 0;
    private lastRecv = performance.now();
    private lastPing = performance.now();
    private lingerUntil = 0;

    private readonly ipOverhead: number;
    private readonly timeoutMs: number;
    private readonly ownsSocket: boolean;

    constructor(
        public readonly socket: dgram.Socket,
        public readonly remote: Endpoint,
        public readonly mtu: number,
        opts: ConnOptions = {},
    ) {
        super();
        if (mtu < MIN_MTU || mtu > 65535)
            throw new RangeError(`Bad MTU ${mtu}`);
        this.role = opts.role ?? "server";
        this.ownsSocket = opts.ownsSocket ?? false;
        this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        this.remoteGuid = opts.remoteGuid;
        this.ipOverhead = isIPv6(remote.address) ? 48 : 28;

        this.on("newListener", (event) => {
            if (event === "data") queueMicrotask(() => this.drainBacklog());
        });
        this.ticker = setInterval(() => this.tick(), TICK_MS);
    }

    /** smooth rtt */
    get rttMs(): number {
        return this.rtt.has ? this.rtt.srtt : 0;
    }

    write(
        data: Buffer,
        reliability: Reliability = Reliability.ReliableOrdered,
        channel = 0,
    ): void {
        if (this.closed || data.length === 0) return;
        const maxSingle =
            this.mtu -
            this.ipOverhead -
            4 -
            frameHeaderSize(reliability, false);
        const maxSplit =
            this.mtu - this.ipOverhead - 4 - frameHeaderSize(reliability, true);
        const parts = data.length <= maxSingle ? [data] : chunk(data, maxSplit);
        if (parts.length > MAX_SPLIT_COUNT)
            throw new RangeError(`Packet too large (${data.length} bytes)`);

        let orderIndex = 0,
            sequenceIndex = 0;
        if (isOrdered(reliability)) {
            orderIndex = this.orderWrite[channel]++ & 0xffffff;
            this.seqWrite[channel] = 0;
        } else if (isSequenced(reliability)) {
            orderIndex = this.orderWrite[channel] & 0xffffff;
            sequenceIndex = this.seqWrite[channel]++ & 0xffffff;
        }
        const splitId = parts.length > 1 ? this.splitId++ & 0xffff : 0;

        for (let i = 0; i < parts.length; i++) {
            const f = new Frame();
            f.reliability = reliability;
            f.content = parts[i];
            f.orderIndex = orderIndex;
            f.sequenceIndex = sequenceIndex;
            f.orderChannel = channel;
            if (isReliable(reliability))
                f.messageIndex = this.messageIndex++ & 0xffffff;
            if (parts.length > 1) {
                f.split = true;
                f.splitCount = parts.length;
                f.splitIndex = i;
                f.splitId = splitId;
            }
            this.sendQueue.push(f);
        }
        this.scheduleFlush();
    }

    connect(clientGuid: bigint): void {
        const cr = new ConnectionRequest();
        cr.clientGUID = clientGuid;
        cr.requestTime = BigInt(Date.now());
        this.write(cr.marshal());
    }

    receive(buf: Buffer): void {
        if (this.disposed || buf.length === 0) return;
        this.lastRecv = performance.now();
        try {
            const head = buf[0];
            if (head & BITFLAG_ACK) return this.handleAck(buf.subarray(1));
            if (head & BITFLAG_NACK) return this.handleNack(buf.subarray(1));
            if (head & BITFLAG_DATAGRAM && !this.closed)
                this.receiveDatagram(buf);
        } catch (e) {
            this.emit("warning", e);
        }
    }

    close(reason = "closed"): void {
        if (this.closed) return;
        if (!this.disposed) {
            try {
                this.write(
                    Buffer.from([ID.ID_DISCONNECT_NOTIFICATION]),
                    Reliability.ReliableOrdered,
                );
                this.flushAcks();
                this.flush();
            } catch {
                /* nothing to do */
            }
        }
        this.closed = true;
        this.lingerUntil = performance.now() + LINGER_MS;
        this.emit("close", reason);
    }

    closeImmediately(): void {
        this.close("closeImmediately");
    }

    destroy(reason = "destroyed"): void {
        if (this.disposed) return;
        const wasClosed = this.closed;
        this.dispose();
        if (!wasClosed) this.emit("close", reason);
    }

    private scheduleFlush(): void {
        if (this.flushScheduled) return;
        this.flushScheduled = true;
        queueMicrotask(() => {
            this.flushScheduled = false;
            this.flush();
        });
    }

    private flush(): void {
        if (this.disposed) return;
        const maxPayload = this.mtu - this.ipOverhead - 4;
        let batch: Frame[] = [];
        let size = 0;
        let budget = Math.max(0, Math.floor(this.cc.cwnd) - this.inflight.size);

        const sendBatch = () => {
            if (batch.length === 0) return;
            if (batch.some((f) => isReliable(f.reliability))) budget--;
            this.sendDatagram(batch);
            batch = [];
            size = 0;
        };

        for (const queue of [this.resendQueue, this.sendQueue]) {
            let consumed = 0;
            for (const f of queue) {
                const fs = f.size;
                if (batch.length > 0 && size + fs > maxPayload) sendBatch();
                if (
                    batch.length === 0 &&
                    isReliable(f.reliability) &&
                    budget <= 0
                )
                    break;
                batch.push(f);
                size += fs;
                consumed++;
            }
            queue.splice(0, consumed);
        }
        sendBatch();
    }

    private sendDatagram(frames: Frame[]): void {
        const seq = this.seq;
        this.seq = (this.seq + 1) & 0xffffff;
        const w = new Writer(this.mtu);
        w.u8(BITFLAG_DATAGRAM | 0x04);
        w.u24(seq);
        const reliable: Frame[] = [];
        let tries = 0;
        for (const f of frames) {
            f.write(w);
            if (isReliable(f.reliability)) {
                reliable.push(f);
                tries = Math.max(tries, f.tries);
            }
        }
        if (reliable.length > 0)
            this.inflight.set(seq, {
                frames: reliable,
                sentAt: performance.now(),
                tries,
            });
        this.rawSend(w.toBuffer());
    }

    private rawSend(buf: Buffer): void {
        try {
            this.socket.send(buf, this.remote.port, this.remote.address, noop);
        } catch {
            /* сокет закрыт */
        }
    }

    private requeue(rec: InFlight): void {
        for (const f of rec.frames) {
            f.tries++;
            this.resendQueue.push(f);
        }
    }

    private handleAck(buf: Buffer): void {
        const ack = new Acknowledgement();
        ack.read(buf);
        const now = performance.now();
        for (const s of ack.packets) {
            const rec = this.inflight.get(s);
            if (!rec) continue;
            this.inflight.delete(s);
            this.rtt.sample(now - rec.sentAt);
            this.cc.onAck();
        }
        if (this.resendQueue.length || this.sendQueue.length)
            this.scheduleFlush();
    }

    private handleNack(buf: Buffer): void {
        const nack = new Acknowledgement();
        nack.read(buf);
        let loss = false;
        for (const s of nack.packets) {
            const rec = this.inflight.get(s);
            if (!rec) continue;
            this.inflight.delete(s);
            this.requeue(rec);
            loss = true;
        }
        if (loss) {
            this.cc.onLoss(performance.now(), this.rtt.srtt);
            this.scheduleFlush();
        }
    }

    private sendAckRecords(flag: number, sorted: number[]): void {
        const maxBody = this.mtu - this.ipOverhead - 1;
        let pos = 0;
        while (pos < sorted.length) {
            const { buffer, processed } = Acknowledgement.encode(
                sorted,
                pos,
                maxBody,
            );
            if (processed === 0) break;
            const w = new Writer(buffer.length + 1);
            w.u8(flag);
            w.bytes(buffer);
            this.rawSend(w.toBuffer());
            pos += processed;
        }
    }

    private flushAcks(): void {
        if (this.ackQueue.length === 0) return;
        const sorted = [...new Set(this.ackQueue)].sort((a, b) => a - b);
        this.ackQueue = [];
        this.sendAckRecords(BITFLAG_DATAGRAM | BITFLAG_ACK, sorted);
    }

    private checkResend(now: number): void {
        if (this.inflight.size === 0) return;
        const baseRto = this.rtt.rto;
        let timedOut = false;
        for (const [seq, rec] of this.inflight) {
            const age = now - rec.sentAt;
            if (age < baseRto) break;
            if (age >= baseRto * (1 << Math.min(rec.tries, 5))) {
                this.inflight.delete(seq);
                this.requeue(rec);
                timedOut = true;
            }
        }
        if (timedOut) this.cc.onTimeout(now);
    }

    private receiveDatagram(buf: Buffer): void {
        const r = new Reader(buf);
        r.u8();
        const seq = r.u24();
        this.ackQueue.push(seq);
        this.window.observe(seq, performance.now());
        while (r.remaining() > 0 && !this.closed)
            this.handleFrame(Frame.read(r));
    }

    private handleFrame(f: Frame): void {
        if (
            isReliable(f.reliability) &&
            !this.reliableWindow.add(f.messageIndex)
        )
            return;
        if (f.split) {
            const whole = this.reassemble(f);
            if (!whole) return;
            f = whole;
        }
        const rel = f.reliability;
        if (isOrdered(rel)) {
            let ch = this.ordered.get(f.orderChannel);
            if (!ch)
                this.ordered.set(f.orderChannel, (ch = new OrderedChannel()));
            for (const c of ch.add(f.orderIndex, f.content)) {
                if (this.closed) break;
                this.handlePayload(c);
            }
        } else if (isSequenced(rel)) {
            let ch = this.sequenced.get(f.orderChannel);
            if (!ch)
                this.sequenced.set(
                    f.orderChannel,
                    (ch = new SequencedChannel()),
                );
            if (ch.accept(f.sequenceIndex)) this.handlePayload(f.content);
        } else {
            this.handlePayload(f.content);
        }
    }

    private reassemble(f: Frame): Frame | null {
        let s = this.splits.get(f.splitId);
        if (!s) {
            if (this.splits.size >= MAX_CONCURRENT_SPLITS) {
                this.destroy("too many split packets");
                return null;
            }
            s = {
                parts: new Array<Buffer | undefined>(f.splitCount).fill(
                    undefined,
                ),
                received: 0,
                bytes: 0,
                createdAt: performance.now(),
            };
            this.splits.set(f.splitId, s);
        }
        if (s.parts.length !== f.splitCount) return null;
        if (s.parts[f.splitIndex] !== undefined) return null;

        s.parts[f.splitIndex] = f.content;
        s.received++;
        s.bytes += f.content.length;
        this.splitBytes += f.content.length;
        if (this.splitBytes > MAX_SPLIT_BYTES) {
            this.destroy("split buffer overflow");
            return null;
        }
        if (s.received < s.parts.length) return null;

        this.splits.delete(f.splitId);
        this.splitBytes -= s.bytes;
        const whole = new Frame();
        whole.reliability = f.reliability;
        whole.orderIndex = f.orderIndex;
        whole.sequenceIndex = f.sequenceIndex;
        whole.orderChannel = f.orderChannel;
        whole.content = Buffer.concat(s.parts as Buffer[]);
        return whole;
    }

    private expireSplits(now: number): void {
        for (const [id, s] of this.splits) {
            if (now - s.createdAt > SPLIT_TTL_MS) {
                this.splits.delete(id);
                this.splitBytes -= s.bytes;
            }
        }
    }

    private handlePayload(buf: Buffer): void {
        if (buf.length === 0) return;
        switch (buf[0]) {
            case ID.ID_CONNECTED_PING: {
                const w = new Writer(17);
                w.u8(ID.ID_CONNECTED_PONG);
                w.u64(new Reader(buf.subarray(1)).u64());
                w.u64(BigInt(Date.now()));
                this.write(w.toBuffer(), Reliability.Unreliable);
                return;
            }
            case ID.ID_CONNECTED_PONG:
                return;
            case ID.ID_DISCONNECT_NOTIFICATION:
                this.destroy("peer disconnected");
                return;
            case ID.ID_CONNECTION_REQUEST:
                if (this.role === "server")
                    return this.onConnectionRequest(buf);
                break;
            case ID.ID_NEW_INCOMING_CONNECTION:
                if (this.role === "server") return this.markConnected();
                break;
            case ID.ID_CONNECTION_REQUEST_ACCEPTED:
                if (this.role === "client") return this.onAccepted(buf);
                break;
        }
        if (!this.handshakeComplete) {
            if (this.role !== "server") return;
            this.markConnected();
        }
        this.emitData(buf);
    }

    private onConnectionRequest(buf: Buffer): void {
        if (this.handshakeComplete) return;
        const req = ConnectionRequest.unmarshal(buf);
        const acc = new ConnectionRequestAccepted();
        acc.clientAddress = Address.of(this.remote.address, this.remote.port);
        acc.systemIndex = 0;
        acc.requestTime = req.requestTime;
        acc.acceptedTime = BigInt(Date.now());
        this.write(acc.marshal());
    }

    private onAccepted(buf: Buffer): void {
        if (this.handshakeComplete) return;
        const acc = ConnectionRequestAccepted.unmarshal(buf);
        const nic = new NewIncomingConnection();
        nic.serverAddress = Address.of(this.remote.address, this.remote.port);
        nic.requestTime = acc.acceptedTime;
        nic.acceptedTime = BigInt(Date.now());
        this.write(nic.marshal());
        this.markConnected();
    }

    private markConnected(): void {
        if (this.handshakeComplete) return;
        this.handshakeComplete = true;
        this.emit("connected");
    }

    private emitData(buf: Buffer): void {
        if (this.listenerCount("data") === 0) {
            if (this.backlogBytes + buf.length > MAX_BACKLOG_BYTES) {
                this.destroy("backlog overflow");
                return;
            }
            this.backlog.push(buf);
            this.backlogBytes += buf.length;
            return;
        }
        if (this.backlog.length) this.drainBacklog();
        this.emit("data", buf);
    }

    private drainBacklog(): void {
        while (
            this.backlog.length &&
            this.listenerCount("data") > 0 &&
            !this.disposed
        ) {
            const b = this.backlog.shift()!;
            this.backlogBytes -= b.length;
            this.emit("data", b);
        }
    }

    private tick(): void {
        if (this.disposed) return;
        const now = performance.now();
        this.ticks++;
        this.checkResend(now);

        if (this.closed) {
            if (
                (this.inflight.size === 0 && this.resendQueue.length === 0) ||
                now >= this.lingerUntil
            )
                this.dispose();
            else this.flush();
            return;
        }

        this.flushAcks();
        const grace = this.rtt.has
            ? Math.min(100, Math.max(10, this.rtt.srtt * 0.5))
            : 30;
        const nacks = this.window.collectNacks(now, grace);
        if (nacks.length)
            this.sendAckRecords(BITFLAG_DATAGRAM | BITFLAG_NACK, nacks);

        if (this.resendQueue.length || this.sendQueue.length) this.flush();

        if (this.handshakeComplete && now - this.lastPing >= PING_INTERVAL_MS) {
            this.lastPing = now;
            const w = new Writer(9);
            w.u8(ID.ID_CONNECTED_PING);
            w.u64(BigInt(Date.now()));
            this.write(w.toBuffer(), Reliability.Unreliable);
        }
        if (this.ticks % 100 === 0) this.expireSplits(now);
        if (now - this.lastRecv > this.timeoutMs) this.destroy("timeout");
    }

    private dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.closed = true;
        clearInterval(this.ticker);
        this.sendQueue.length = 0;
        this.resendQueue.length = 0;
        this.inflight.clear();
        this.splits.clear();
        this.backlog.length = 0;
        if (this.ownsSocket) {
            try {
                this.socket.close();
            } catch {
                /* уже закрыт */
            }
        }
        this.emit("dispose");
    }
}
