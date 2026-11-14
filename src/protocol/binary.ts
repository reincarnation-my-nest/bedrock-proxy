const MAX_VARUINT32 = 5;
const MAX_VARUINT64 = 10;

export class BinaryReader {
    offset = 0;
    constructor(public readonly data: Buffer) {}

    get remaining(): number { return this.data.length - this.offset; }
    get eof(): boolean { return this.offset >= this.data.length; }

    private need(n: number): void {
        if (n < 0 || this.offset + n > this.data.length) {
            throw new RangeError(`BinaryReader: need ${n} bytes at ${this.offset}, have ${this.remaining}`);
        }
    }

    u8(): number { this.need(1); return this.data[this.offset++]; }
    i8(): number { this.need(1); return this.data.readInt8(this.offset++); }
    bool(): boolean { return this.u8() !== 0; }

    u16le(): number { this.need(2); const v = this.data.readUInt16LE(this.offset); this.offset += 2; return v; }
    i16le(): number { this.need(2); const v = this.data.readInt16LE(this.offset); this.offset += 2; return v; }
    u32le(): number { this.need(4); const v = this.data.readUInt32LE(this.offset); this.offset += 4; return v; }
    i32le(): number { this.need(4); const v = this.data.readInt32LE(this.offset); this.offset += 4; return v; }
    u64le(): bigint { this.need(8); const v = this.data.readBigUInt64LE(this.offset); this.offset += 8; return v; }
    i64le(): bigint { this.need(8); const v = this.data.readBigInt64LE(this.offset); this.offset += 8; return v; }
    f32le(): number { this.need(4); const v = this.data.readFloatLE(this.offset); this.offset += 4; return v; }
    f64le(): number { this.need(8); const v = this.data.readDoubleLE(this.offset); this.offset += 8; return v; }

    i32be(): number { this.need(4); const v = this.data.readInt32BE(this.offset); this.offset += 4; return v; }

    varUInt(): number {
        let result = 0, shift = 0;
        for (let i = 0; i < MAX_VARUINT32; i++) {
            const b = this.u8();
            result |= (b & 0x7f) << shift;
            if ((b & 0x80) === 0) return result >>> 0;
            shift += 7;
        }
        throw new RangeError('VarUInt32: too long');
    }

    varInt(): number {
        const v = this.varUInt();
        return (v >>> 1) ^ -(v & 1);
    }

    varUInt64(): bigint {
        let result = 0n, shift = 0n;
        for (let i = 0; i < MAX_VARUINT64; i++) {
            const b = this.u8();
            result |= BigInt(b & 0x7f) << shift;
            if ((b & 0x80) === 0) return result;
            shift += 7n;
        }
        throw new RangeError('VarUInt64: too long');
    }

    varInt64(): bigint {
        const v = this.varUInt64();
        return (v >> 1n) ^ -(v & 1n);
    }

    bytes(n: number): Buffer {
        this.need(n);
        const b = Buffer.from(this.data.subarray(this.offset, this.offset + n));
        this.offset += n;
        return b;
    }

    string(): string {
        const len = this.varUInt();
        return this.bytes(len).toString('utf8');
    }

    skip(n: number): void { this.need(n); this.offset += n; }
}

export class BinaryWriter {
    private buf: Buffer;
    private len = 0;

    constructor(capacity = 64) { this.buf = Buffer.allocUnsafe(Math.max(capacity, 16)); }

    get length(): number { return this.len; }

    private ensure(n: number): void {
        const need = this.len + n;
        if (need <= this.buf.length) return;
        let cap = this.buf.length * 2;
        while (cap < need) cap *= 2;
        const nb = Buffer.allocUnsafe(cap);
        this.buf.copy(nb, 0, 0, this.len);
        this.buf = nb;
    }

    u8(v: number): void { this.ensure(1); this.buf[this.len++] = v & 0xff; }
    i8(v: number): void { this.ensure(1); this.buf.writeInt8(v, this.len); this.len += 1; }
    bool(v: boolean): void { this.u8(v ? 1 : 0); }

    u16le(v: number): void { this.ensure(2); this.buf.writeUInt16LE(v & 0xffff, this.len); this.len += 2; }
    i16le(v: number): void { this.ensure(2); this.buf.writeInt16LE(v | 0, this.len); this.len += 2; }
    u32le(v: number): void { this.ensure(4); this.buf.writeUInt32LE(v >>> 0, this.len); this.len += 4; }
    i32le(v: number): void { this.ensure(4); this.buf.writeInt32LE(v | 0, this.len); this.len += 4; }
    u64le(v: bigint | number): void { this.ensure(8); this.buf.writeBigUInt64LE(BigInt.asUintN(64, BigInt(v)), this.len); this.len += 8; }
    i64le(v: bigint | number): void { this.ensure(8); this.buf.writeBigInt64LE(BigInt.asIntN(64, BigInt(v)), this.len); this.len += 8; }
    f32le(v: number): void { this.ensure(4); this.buf.writeFloatLE(v, this.len); this.len += 4; }
    f64le(v: number): void { this.ensure(8); this.buf.writeDoubleLE(v, this.len); this.len += 8; }

    i32be(v: number): void { this.ensure(4); this.buf.writeInt32BE(v | 0, this.len); this.len += 4; }

    varUInt(v: number): void {
        v >>>= 0;
        while (v >= 0x80) { this.u8((v & 0x7f) | 0x80); v >>>= 7; }
        this.u8(v);
    }

    varInt(v: number): void {
        this.varUInt((v << 1) ^ (v >> 31));
    }

    varUInt64(v: bigint): void {
        v = BigInt.asUintN(64, v);
        while (v >= 0x80n) { this.u8(Number(v & 0x7fn) | 0x80); v >>= 7n; }
        this.u8(Number(v));
    }

    varInt64(v: bigint): void {
        this.varUInt64((v << 1n) ^ (v >> 63n));
    }

    bytes(v: Uint8Array): void { this.ensure(v.length); this.buf.set(v, this.len); this.len += v.length; }

    string(s: string): void {
        const b = Buffer.from(s, 'utf8');
        this.varUInt(b.length);
        this.bytes(b);
    }

    toBuffer(): Buffer { return this.buf.subarray(0, this.len); }
}
