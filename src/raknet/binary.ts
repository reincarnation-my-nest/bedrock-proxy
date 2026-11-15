import { randomBytes } from "node:crypto";

export function randomGuid(): bigint {
    return randomBytes(8).readBigInt64BE() & 0x7fffffffffffffffn;
}

export function unwrap24(value: number, reference: number): number {
    let d = (value - reference) & 0xffffff;
    if (d >= 0x800000) d -= 0x1000000;
    return reference + d;
}

export class Reader {
    offset = 0;
    constructor(public readonly data: Buffer) {}

    remaining(): number {
        return this.data.length - this.offset;
    }

    private need(n: number): void {
        if (n < 0 || this.offset + n > this.data.length) {
            throw new RangeError(
                `Reader: need ${n} bytes at offset ${this.offset}, have ${this.remaining()}`,
            );
        }
    }

    u8(): number {
        this.need(1);
        return this.data[this.offset++];
    }
    u16(): number {
        this.need(2);
        const v = this.data.readUInt16BE(this.offset);
        this.offset += 2;
        return v;
    }
    u16le(): number {
        this.need(2);
        const v = this.data.readUInt16LE(this.offset);
        this.offset += 2;
        return v;
    }

    u24(): number {
        this.need(3);
        const d = this.data,
            o = this.offset;
        this.offset += 3;
        return d[o] | (d[o + 1] << 8) | (d[o + 2] << 16);
    }

    u32(): number {
        this.need(4);
        const v = this.data.readUInt32BE(this.offset);
        this.offset += 4;
        return v;
    }
    u64(): bigint {
        this.need(8);
        const v = this.data.readBigUInt64BE(this.offset);
        this.offset += 8;
        return v;
    }

    bytes(n: number): Buffer {
        this.need(n);
        const b = Buffer.from(this.data.subarray(this.offset, this.offset + n));
        this.offset += n;
        return b;
    }

    skip(n: number): void {
        this.need(n);
        this.offset += n;
    }
}

export class Writer {
    private buf: Buffer;
    private len = 0;

    constructor(capacity = 64) {
        this.buf = Buffer.allocUnsafe(Math.max(capacity, 16));
    }

    get length(): number {
        return this.len;
    }

    private ensure(n: number): void {
        const need = this.len + n;
        if (need <= this.buf.length) return;
        let cap = this.buf.length * 2;
        while (cap < need) cap *= 2;
        const nb = Buffer.allocUnsafe(cap);
        this.buf.copy(nb, 0, 0, this.len);
        this.buf = nb;
    }

    u8(v: number): void {
        this.ensure(1);
        this.buf[this.len++] = v & 0xff;
    }
    u16(v: number): void {
        this.ensure(2);
        this.buf.writeUInt16BE(v & 0xffff, this.len);
        this.len += 2;
    }
    u16le(v: number): void {
        this.ensure(2);
        this.buf.writeUInt16LE(v & 0xffff, this.len);
        this.len += 2;
    }

    u24(v: number): void {
        this.ensure(3);
        this.buf[this.len++] = v & 0xff;
        this.buf[this.len++] = (v >> 8) & 0xff;
        this.buf[this.len++] = (v >> 16) & 0xff;
    }

    u32(v: number): void {
        this.ensure(4);
        this.buf.writeUInt32BE(v >>> 0, this.len);
        this.len += 4;
    }

    u64(v: bigint | number): void {
        this.ensure(8);
        this.buf.writeBigUInt64BE(BigInt.asUintN(64, BigInt(v)), this.len);
        this.len += 8;
    }

    bytes(v: Uint8Array): void {
        this.ensure(v.length);
        this.buf.set(v, this.len);
        this.len += v.length;
    }

    toBuffer(): Buffer {
        return this.buf.subarray(0, this.len);
    }
}
