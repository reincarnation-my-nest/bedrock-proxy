import type { BinaryReader, BinaryWriter } from '../binary.js';

export interface Packet {
    readonly pid: number;
    read(r: BinaryReader): void;
    write(w: BinaryWriter): void;
}

export type PacketCtor<T extends Packet = Packet> = new () => T;

export class RawPacket implements Packet {
    constructor(public readonly pid: number, public payload: Buffer = Buffer.alloc(0)) {}
    read(r: BinaryReader): void { this.payload = r.bytes(r.remaining); }
    write(w: BinaryWriter): void { w.bytes(this.payload); }
}
