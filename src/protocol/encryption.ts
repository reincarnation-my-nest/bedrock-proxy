import {
    createCipheriv,
    createDecipheriv,
    createHash,
    createPublicKey,
    diffieHellman,
    type Cipher,
    type Decipher,
    type KeyObject,
} from 'node:crypto';

export class EncryptionSession {
    active = false;
    private send: Cipher | null = null;
    private recv: Decipher | null = null;
    private key: Buffer | null = null;
    private sendCounter = 0n;
    private recvCounter = 0n;

    onHandshake(jwt: string, privateKey: KeyObject): void {
        if (this.active) throw new Error('encryption already initialized');

        const parts = jwt.split('.');
        if (parts.length !== 3) throw new Error('invalid JWT structure');

        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as { x5u?: unknown };
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { salt?: unknown };

        if (typeof header.x5u !== 'string') throw new Error('x5u missing');
        if (typeof payload.salt !== 'string') throw new Error('salt missing');

        const serverPublicKey = createPublicKey({
            key: Buffer.from(header.x5u, 'base64'),
            format: 'der',
            type: 'spki',
        });

        const sharedSecret = diffieHellman({
            privateKey,
            publicKey: serverPublicKey,
        });

        const salt = Buffer.from(payload.salt, 'base64');
        const hash = createHash('sha256')
            .update(Buffer.concat([salt, sharedSecret]))
            .digest();

        this.key = hash;

        const iv = Buffer.allocUnsafe(16);
        hash.copy(iv, 0, 0, 12);
        iv.writeUInt32BE(2, 12);

        this.send = createCipheriv('aes-256-ctr', this.key, iv);
        this.recv = createDecipheriv('aes-256-ctr', this.key, iv);
        this.active = true;
    }

    encryptBatch(dataAfterFE: Buffer): Buffer {
        if (!this.send || !this.key) throw new Error('encryption not initialized');
        const checksum = this.computeChecksum(this.sendCounter++, dataAfterFE);
        return this.send.update(Buffer.concat([dataAfterFE, checksum]));
    }

    decryptBatch(encrypted: Buffer): Buffer {
        if (!this.recv || !this.key) throw new Error('encryption not initialized');
        if (encrypted.length < 8) throw new Error(`encrypted batch too short: ${encrypted.length}`);
        const decrypted = this.recv.update(encrypted);
        const data = decrypted.subarray(0, decrypted.length - 8);
        const received = decrypted.subarray(decrypted.length - 8);
        const expected = this.computeChecksum(this.recvCounter++, data);
        if (!received.equals(expected)) {
            throw new Error(`batch checksum mismatch (counter ${this.recvCounter - 1n})`);
        }
        return data;
    }

    private computeChecksum(counter: bigint, data: Buffer): Buffer {
        const counterBuf = Buffer.allocUnsafe(8);
        counterBuf.writeBigUInt64LE(counter);
        return createHash('sha256')
            .update(counterBuf)
            .update(data)
            .update(this.key!)
            .digest()
            .subarray(0, 8);
    }
}
