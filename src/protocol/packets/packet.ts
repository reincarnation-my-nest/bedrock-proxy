import type { BinaryReader, BinaryWriter } from '../binary.js';

export interface Packet {
    readonly pid: number;
    readonly header?: number;
    read(r: BinaryReader, protocol: number): void;
    write(w: BinaryWriter, protocol: number): void;
}

export type PacketCtor<T extends Packet = Packet> = new () => T;

export class RawPacket implements Packet {
    constructor(
        public readonly pid: number,
        public payload: Buffer = Buffer.alloc(0),
        public readonly header: number = pid,
    ) {}

    read(r: BinaryReader, protocol: number): void { this.payload = r.bytes(r.remaining); }
    write(w: BinaryWriter, protocol: number): void { w.bytes(this.payload); }
}
