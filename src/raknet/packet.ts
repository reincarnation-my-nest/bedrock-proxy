import { Reader, Writer } from "./binary.js";

export enum Reliability {
    Unreliable = 0,
    UnreliableSequenced = 1,
    Reliable = 2,
    ReliableOrdered = 3,
    ReliableSequenced = 4,
    UnreliableWithAckReceipt = 5,
    ReliableWithAckReceipt = 6,
    ReliableOrderedWithAckReceipt = 7,
}

export const isReliable = (r: Reliability) =>
    r === 2 || r === 3 || r === 4 || r === 6 || r === 7;
export const isSequenced = (r: Reliability) => r === 1 || r === 4;
export const isOrdered = (r: Reliability) => r === 3 || r === 7;
export const hasOrderInfo = (r: Reliability) => isOrdered(r) || isSequenced(r);

export const BITFLAG_DATAGRAM = 0x80;
export const BITFLAG_ACK = 0x40;
export const BITFLAG_NACK = 0x20;
export const SPLIT_FLAG = 0x10;

export const MAX_SPLIT_COUNT = 16384;

export function frameHeaderSize(rel: Reliability, split: boolean): number {
    let n = 3; // flags ...
    if (isReliable(rel)) n += 3;
    if (isSequenced(rel)) n += 3;
    if (hasOrderInfo(rel)) n += 4;
    if (split) n += 10;
    return n;
}

export class Frame {
    reliability: Reliability = Reliability.ReliableOrdered;
    messageIndex = 0;
    sequenceIndex = 0;
    orderIndex = 0;
    orderChannel = 0;
    content: Buffer = Buffer.alloc(0);
    split = false;
    splitCount = 0;
    splitId = 0;
    splitIndex = 0;
    tries = 0;

    get size(): number {
        return (
            frameHeaderSize(this.reliability, this.split) + this.content.length
        );
    }

    write(w: Writer): void {
        let header = this.reliability << 5;
        if (this.split) header |= SPLIT_FLAG;
        w.u8(header);
        w.u16(this.content.length << 3);
        if (isReliable(this.reliability)) w.u24(this.messageIndex);
        if (isSequenced(this.reliability)) w.u24(this.sequenceIndex);
        if (hasOrderInfo(this.reliability)) {
            w.u24(this.orderIndex);
            w.u8(this.orderChannel);
        }
        if (this.split) {
            w.u32(this.splitCount);
            w.u16(this.splitId);
            w.u32(this.splitIndex);
        }
        w.bytes(this.content);
    }

    static read(r: Reader): Frame {
        const f = new Frame();
        const header = r.u8();
        f.split = (header & SPLIT_FLAG) !== 0;
        f.reliability = (header >> 5) as Reliability;
        const len = (r.u16() + 7) >> 3;
        if (len === 0) throw new RangeError("Empty frame");
        if (isReliable(f.reliability)) f.messageIndex = r.u24();
        if (isSequenced(f.reliability)) f.sequenceIndex = r.u24();
        if (hasOrderInfo(f.reliability)) {
            f.orderIndex = r.u24();
            f.orderChannel = r.u8() & 31;
        }
        if (f.split) {
            f.splitCount = r.u32();
            f.splitId = r.u16();
            f.splitIndex = r.u32();
            if (
                f.splitCount === 0 ||
                f.splitCount > MAX_SPLIT_COUNT ||
                f.splitIndex >= f.splitCount
            ) {
                throw new RangeError("Bad split header");
            }
        }
        f.content = r.bytes(len);
        return f;
    }
}

/** idk o-original slikenet credits */
export function chunk(data: Buffer, max: number): Buffer[] {
    const out: Buffer[] = [];
    for (let off = 0; off < data.length; off += max)
        out.push(data.subarray(off, Math.min(off + max, data.length)));
    return out;
}
