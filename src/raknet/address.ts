import { Reader, Writer } from "./binary.js";

function parseIPv6(input: string): Buffer {
    let ip = input;
    const zone = ip.indexOf("%");
    if (zone >= 0) ip = ip.slice(0, zone);

    const lastColon = ip.lastIndexOf(":");
    const tail = ip.slice(lastColon + 1);
    if (tail.includes(".")) {
        const o = tail.split(".").map(Number);
        ip =
            ip.slice(0, lastColon + 1) +
            ((o[0] << 8) | o[1]).toString(16) +
            ":" +
            ((o[2] << 8) | o[3]).toString(16);
    }

    const parse = (s: string) =>
        s === "" ? [] : s.split(":").map((g) => parseInt(g, 16));
    const halves = ip.split("::");
    let groups: number[];
    if (halves.length === 2) {
        const h = parse(halves[0]),
            t = parse(halves[1]);
        groups = [
            ...h,
            ...new Array<number>(Math.max(0, 8 - h.length - t.length)).fill(0),
            ...t,
        ];
    } else {
        groups = parse(ip);
    }
    if (groups.length !== 8 || groups.some((g) => !Number.isFinite(g)))
        throw new RangeError(`Bad IPv6 address: ${input}`);
    const b = Buffer.alloc(16);
    groups.forEach((g, i) => b.writeUInt16BE(g & 0xffff, i * 2));
    return b;
}

function formatIPv6(b: Buffer): string {
    const parts: string[] = [];
    for (let i = 0; i < 16; i += 2) parts.push(b.readUInt16BE(i).toString(16));
    return parts.join(":");
}

export class Address {
    constructor(
        public ip = "0.0.0.0",
        public port = 0,
    ) {}

    static of(ip: string, port: number): Address {
        return new Address(ip, port);
    }

    get v6(): boolean {
        return this.ip.includes(":");
    }

    static read(r: Reader): Address {
        const version = r.u8();
        if (version === 4) {
            // ipv4 support ...
            const a = r.u8() ^ 0xff,
                b = r.u8() ^ 0xff,
                c = r.u8() ^ 0xff,
                d = r.u8() ^ 0xff;
            return new Address(`${a}.${b}.${c}.${d}`, r.u16());
        }
        if (version === 6) {
            r.skip(2); // idk what is this bruh
            const port = r.u16();
            r.skip(4); // flowinfo ...
            const raw = r.bytes(16);
            r.skip(4); // scope id ...
            return new Address(formatIPv6(raw), port);
        }
        throw new RangeError(`Unknown IP version ${version}`);
    }

    write(w: Writer): void {
        if (!this.v6) {
            const o = this.ip.split(".").map((x) => Number(x) & 0xff);
            if (o.length !== 4)
                throw new RangeError(`Bad IPv4 address: ${this.ip}`);
            w.u8(4);
            for (const x of o) w.u8(x ^ 0xff);
            w.u16(this.port);
        } else {
            w.u8(6);
            w.u16le(23);
            w.u16(this.port);
            w.u32(0);
            w.bytes(parseIPv6(this.ip));
            w.u32(0);
        }
    }
}
