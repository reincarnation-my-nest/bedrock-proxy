import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PeerConnection, type DataChannel } from 'node-datachannel';

const MAX_SEGMENT_SIZE = 10000;
const FE_PREFIX = Buffer.from([0xfe]);

export interface LoginKeyPair {
    privateKey: crypto.KeyObject;
    publicKeyDer: Buffer;
}

export function buildIdentityAttribute(
    sdp: string,
    keyPair?: LoginKeyPair,
    customToken?: string,
): string {
    const fpMatch = sdp.match(/a=fingerprint:(\S+)\s+(\S+)/);
    if (!fpMatch) return '';

    const algorithm = fpMatch[1];
    const digest = fpMatch[2].toUpperCase();

    const kp = keyPair ?? (() => {
        const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'secp384r1' });
        return { privateKey, publicKeyDer: publicKey.export({ type: 'spki', format: 'der' }) };
    })();

    const cpk = kp.publicKeyDer.toString('base64');

    const signEs384 = (headerObj: object, payloadBuf: Buffer, detached: boolean): string => {
        const hB64 = Buffer.from(JSON.stringify(headerObj)).toString('base64url');
        const pB64 = payloadBuf.toString('base64url');
        const signingInput = `${hB64}.${pB64}`;
        const sig = crypto.sign('sha384', Buffer.from(signingInput, 'utf8'), {
            key: kp.privateKey,
            dsaEncoding: 'ieee-p1363',
        }).toString('base64url');
        return detached ? `${hB64}..${sig}` : `${hB64}.${pB64}.${sig}`;
    };

    const now = Math.floor(Date.now() / 1000);
    const token = customToken ?? signEs384(
        { alg: 'ES384', x5u: cpk },
        Buffer.from(JSON.stringify({
            aud: 'api://auth-minecraft-services/multiplayer',
            cpk,
            exp: now + 3600,
            iat: now,
            iss: 'self',
            ipt: 'PlayFab',
            mid: '0000000000000000',
            tid: '20CA2',
            pfcd: now,
            ap: 15,
            sub: '0000000000000000',
            xid: '0',
            xname: 'Player',
        }), 'utf8'),
        false,
    );

    const fpPayload = JSON.stringify({ fingerprint: [{ algorithm, digest }] });
    const fingerprints = signEs384({ alg: 'ES384' }, Buffer.from(fpPayload, 'utf8'), true);

    const remoteIdentity = {
        assertion: JSON.stringify({ fingerprints, token }),
        idp: { domain: 'self', protocol: 'default' },
    };

    return `a=identity:${Buffer.from(JSON.stringify(remoteIdentity)).toString('base64')}\r\n`;
}

export class NetherNetConn extends EventEmitter {
    closed = false;
    rttMs = 0;

    private pc: PeerConnection | null = null;
    private reliable: DataChannel | null = null;
    private unreliable: DataChannel | null = null;
    private segments: Buffer[] = [];
    private readonly networkId = crypto.randomBytes(8).readBigUInt64LE(0).toString();

    static async dial(
        host: string,
        port: number,
        keyPair?: LoginKeyPair,
        customToken?: string,
    ): Promise<NetherNetConn> {
        const conn = new NetherNetConn();
        await conn.connect(host, port, keyPair, customToken);
        return conn;
    }

    private connect(
        host: string,
        port: number,
        keyPair?: LoginKeyPair,
        customToken?: string,
    ): Promise<void> {
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                this.close('connect timeout');
                reject(new Error('NetherNet: connect timeout'));
            }, 10000);

            this.pc = new PeerConnection('nethernet-client', { iceServers: [] });

            let lastLocalSdp = '';
            let offerSent = false;

            const sendOffer = async () => {
                if (offerSent || this.closed) return;
                const currentSdp = this.pc?.localDescription()?.sdp || lastLocalSdp;
                if (!currentSdp) return;
                offerSent = true;

                const identityLine = buildIdentityAttribute(currentSdp, keyPair, customToken);
                const fullSdp = identityLine && !currentSdp.includes('a=identity:')
                    ? currentSdp.replace(/(t=0 0\r?\n)/, `$1${identityLine}`)
                    : currentSdp;

                try {
                    const url = `http://${host}:${port}/v1/join/${this.networkId}`;

                    const res = await fetch(url, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/sdp',
                            'User-Agent': 'libhttpclient/1.0.0.0',
                        },
                        body: fullSdp,
                    });

                    const answerSdp = await res.text();

                    if (!res.ok) {
                        throw new Error(`HTTP ${res.status}: ${answerSdp}`);
                    }
                    if (!answerSdp.includes('v=0')) {
                        throw new Error(`Invalid SDP answer (code ${answerSdp})`);
                    }

                    this.pc?.setRemoteDescription(answerSdp, 'answer');
                } catch (err) {
                    console.log('[NETHERNET] signaling error:', err);
                    clearTimeout(timeout);
                    this.close('signaling error');
                    reject(err);
                }
            };

            this.pc.onLocalDescription((sdp, type) => {
                if (type === 'offer') lastLocalSdp = sdp;
            });

            this.pc.onGatheringStateChange((state) => {
                if (state === 'complete') {
                    setTimeout(() => void sendOffer(), 20);
                }
            });

            this.pc.onStateChange((state) => {
                if (state === 'failed' || state === 'closed' || state === 'disconnected') {
                    this.close(state);
                }
            });

            this.reliable = this.pc.createDataChannel('ReliableDataChannel');
            this.unreliable = this.pc.createDataChannel('UnreliableDataChannel', {
                unordered: true,
                maxRetransmits: 0,
            });

            this.reliable.onOpen(() => {
                clearTimeout(timeout);
                resolve();
            });

            this.reliable.onMessage((raw) => {
                const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
                if (buf.length < 2) return;

                const remaining = buf[0];
                this.segments.push(buf.subarray(1));

                if (remaining === 0) {
                    const batch = Buffer.concat(this.segments);
                    this.segments = [];
                    this.emit('data', Buffer.concat([FE_PREFIX, batch]));
                }
            });

            this.reliable.onClosed(() => {
                this.close('peer disconnected');
            });

            this.pc.setLocalDescription('offer');
        });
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
        try { this.reliable?.close(); } catch {}
        try { this.unreliable?.close(); } catch {}
        try { this.pc?.close(); } catch {}
        this.emit('close', reason ?? 'closed');
    }
}
