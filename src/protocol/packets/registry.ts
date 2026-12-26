import { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet, PacketCtor } from './packet.js';
import { RawPacket } from './packet.js';

const MAX_PACKET_LEN = 0x1000000;
const PID_MASK = 0x3ff;

const pool = new Map<number, PacketCtor>();

export function registerPacket(pid: number, ctor: PacketCtor): void {
    if (pool.has(pid)) throw new Error(`Duplicate packet id 0x${pid.toString(16)}`);
    pool.set(pid, ctor);
}

export function isKnownPacket(pid: number): boolean {
    return pool.has(pid);
}

export function readFrame(r: BinaryReader, protocol: number): Packet {
    const len = r.varUInt();
    if (len > MAX_PACKET_LEN) throw new RangeError(`Packet too large: ${len}`);
    const body = r.bytes(len);

    const inner = new BinaryReader(body);
    const header = inner.varUInt();
    const pid = header & PID_MASK;

    const Ctor = pool.get(pid);
    if (!Ctor) {
        return new RawPacket(pid, inner.bytes(inner.remaining), header);
    }
    const p = new Ctor();
    p.read(inner, protocol);
    (p as { _origBody?: Buffer; _origProto?: number })._origBody = body;
    (p as { _origBody?: Buffer; _origProto?: number })._origProto = protocol;
    return p;
}

export function writeFrame(w: BinaryWriter, p: Packet, protocol: number): void {
    const inner = new BinaryWriter(64);
    inner.varUInt(p.header ?? p.pid);
    p.write(inner, protocol);

    const body = inner.toBuffer();
    const meta = p as { _origBody?: Buffer; _origProto?: number };
    if (meta._origBody && meta._origProto === protocol && !body.equals(meta._origBody)) {
        /*console.log(
            `[BYTE-MISMATCH] ${p.constructor.name}(0x${p.pid.toString(16)})`,
            `origLen=${meta._origBody.length} newLen=${body.length}`,
            '\nORIG:', meta._origBody.subarray(0, 64).toString('hex'),
            '\nNEW :', body.subarray(0, 64).toString('hex'),
        );*/
    }

    w.varUInt(body.length);
    w.bytes(body);
}
