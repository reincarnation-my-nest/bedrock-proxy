import { Reader, Writer } from "./binary.js";

export const PACKET_RANGE = 0;
export const PACKET_SINGLE = 1;

const MAX_RANGE = 0x10000;
const MAX_TOTAL = 1 << 18;

export class Acknowledgement {
    packets: number[] = [];

    read(buf: Buffer): void {
        const r = new Reader(buf);
        const count = r.u16();
        for (let i = 0; i < count && this.packets.length < MAX_TOTAL; i++) {
            if (r.u8() === PACKET_RANGE) {
                const start = r.u24();
                const end = r.u24();
                const len = Math.min(((end - start) & 0xffffff) + 1, MAX_RANGE);
                for (let k = 0; k < len; k++)
                    this.packets.push((start + k) & 0xffffff);
            } else {
                this.packets.push(r.u24());
            }
        }
    }

    static encode(
        sorted: number[],
        start: number,
        maxBytes: number,
    ): { buffer: Buffer; processed: number } {
        const body = new Writer(128);
        let used = 2,
            records = 0,
            i = start;
        while (i < sorted.length && records < 0xffff) {
            const first = sorted[i];
            let last = first,
                j = i + 1;
            while (j < sorted.length && sorted[j] === last + 1) {
                last = sorted[j];
                j++;
            }
            const size = first === last ? 4 : 7;
            if (used + size > maxBytes) break;
            if (first === last) {
                body.u8(PACKET_SINGLE);
                body.u24(first);
            } else {
                body.u8(PACKET_RANGE);
                body.u24(first);
                body.u24(last);
            }
            used += size;
            records++;
            i = j;
        }
        const out = new Writer(body.length + 2);
        out.u16(records);
        out.bytes(body.toBuffer());
        return { buffer: out.toBuffer(), processed: i - start };
    }
}
