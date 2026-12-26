import http from 'node:http';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PeerConnection, type DataChannel } from 'node-datachannel';
import { ProtocolVersions } from '../protocol/versions.js';
import { buildIdentityAttribute } from './conn.js';

const MAX_SEGMENT_SIZE = 10000;
const FE_PREFIX = Buffer.from([0xfe]);

export class ServerNetherNetConn extends EventEmitter {
    readonly remote: { address: string; port: number };
    closed = false;
    offerSdp: string;

    private pc: PeerConnection;
    private reliable: DataChannel | null = null;
    private unreliable: DataChannel | null = null;
    private segments: Buffer[] = [];
    private backlog: Buffer[] = [];

    constructor(pc: PeerConnection, remote: { address: string; port: number }) {
        super();
        this.pc = pc;
        this.remote = remote;
        this.offerSdp = "";

        this.on('newListener', (event) => {
            if (event === 'data') {
                queueMicrotask(() => this.drainBacklog());
            }
        });

        this.pc.onStateChange((state) => {
            if (state === 'failed' || state === 'closed' || state === 'disconnected') {
                this.close(state);
            }
        });

        this.pc.onDataChannel((dc) => {
            const label = dc.getLabel();
            if (label === 'ReliableDataChannel') {
                this.reliable = dc;
                this.setupReliable(dc);
            } else if (label === 'UnreliableDataChannel') {
                this.unreliable = dc;
            }
        });
    }

    private setupReliable(dc: DataChannel): void {
        dc.onOpen(() => {
            this.emit('connected');
        });

        dc.onMessage((raw) => {
            const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
            if (buf.length < 2) return;

            const remaining = buf[0];
            this.segments.push(buf.subarray(1));

            if (remaining === 0) {
                const batch = Buffer.concat(this.segments);
                this.segments = [];
                this.emitData(Buffer.concat([FE_PREFIX, batch]));
            }
        });

        dc.onClosed(() => {
            this.close('peer disconnected');
        });
    }

    private emitData(buf: Buffer): void {
        if (this.listenerCount('data') === 0) {
            this.backlog.push(buf);
            return;
        }
        this.drainBacklog();
        this.emit('data', buf);
    }

    private drainBacklog(): void {
        while (this.backlog.length > 0 && this.listenerCount('data') > 0 && !this.closed) {
            const b = this.backlog.shift()!;
            this.emit('data', b);
        }
    }

    write(raw: Buffer): void {
        if (!this.reliable || !this.reliable.isOpen() || this.closed) return;
        const payload = raw[0] === 0xfe ? raw.subarray(1) : raw;

        if (payload.length <= MAX_SEGMENT_SIZE) {
            this.reliable.sendMessageBinary(Buffer.concat([Buffer.from([0]), payload]));
            return;
        }

        const total = Math.ceil(payload.length / MAX_SEGMENT_SIZE);
        for (let i = 0; i !== total; i++) {
            const slice = payload.subarray(i * MAX_SEGMENT_SIZE, (i + 1) * MAX_SEGMENT_SIZE);
            const rem = total - 1 - i;
            this.reliable.sendMessageBinary(Buffer.concat([Buffer.from([rem]), slice]));
        }
    }

    close(reason?: string): void {
        if (this.closed) return;
        this.closed = true;
        this.backlog.length = 0;
        try { this.reliable?.close(); } catch {}
        try { this.unreliable?.close(); } catch {}
        try { this.pc.close(); } catch {}
        this.emit('close', reason ?? 'closed');
    }
}

export class NetherNetListener extends EventEmitter {
    private server: http.Server;
    private statusJson = JSON.stringify({
        name: 'Astro Proxy',
        protocol: ProtocolVersions.Latest,
        version: '1.26.50',
        players: 0,
        maxPlayers: 100,
        level: 'Bedrock level',
        gameType: 0,
    });

    constructor(public readonly port: number) {
        super();
        this.server = http.createServer((req, res) => {
            void this.handleHttp(req, res);
        });
    }

    setStatus(status: object): void {
        this.statusJson = JSON.stringify(status);
    }

    listen(): Promise<void> {
        return new Promise((resolve, reject) => {
            this.server.once('error', reject);
            this.server.listen(this.port, '0.0.0.0', () => {
                this.server.off('error', reject);
                resolve();
            });
        });
    }

    close(): void {
        this.server.close();
    }

    private async handleHttp(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        const url = req.url ?? '';

        if (req.method === 'GET' && url === '/v1/join') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(this.statusJson);
            return;
        }

        if (req.method === 'POST' && url.startsWith('/v1/join/')) {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            const offerSdp = Buffer.concat(chunks).toString('utf8');

            const remote = {
                address: req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '127.0.0.1',
                port: req.socket.remotePort ?? 0,
            };

            const pc = new PeerConnection(`nethernet-srv-${crypto.randomUUID()}`, { iceServers: [] });
            const conn = new ServerNetherNetConn(pc, remote);
            conn.offerSdp = offerSdp;

            let answered = false;
            let lastAnswerSdp = '';

            const sendAnswer = () => {
                if (answered) return;
                const rawSdp = pc.localDescription()?.sdp || lastAnswerSdp;
                if (!rawSdp) return;
                answered = true;

                const identityLine = buildIdentityAttribute(rawSdp);
                const fullSdp = identityLine && !rawSdp.includes('a=identity:')
                    ? rawSdp.replace(/(t=0 0\r?\n)/, `$1${identityLine}`)
                    : rawSdp;

                res.writeHead(200, { 'Content-Type': 'application/sdp' });
                res.end(fullSdp);
            };

            pc.onLocalDescription((sdp, type) => {
                if (type === 'answer') lastAnswerSdp = sdp;
            });

            pc.onGatheringStateChange((state) => {
                if (state === 'complete') {
                    setTimeout(sendAnswer, 20);
                }
            });

            setTimeout(sendAnswer, 1500);

            conn.once('connected', () => {
                this.emit('connection', conn);
            });

            pc.setRemoteDescription(offerSdp, 'offer');
            return;
        }

        res.writeHead(404);
        res.end();
    }
}
