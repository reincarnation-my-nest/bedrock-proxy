import { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export class LoginPacket implements Packet {
    readonly pid = PacketIds.Login;
    protocolVersion = 0;
    authInfoJson = '';
    clientDataJwt = '';

    read(r: BinaryReader, protocol: number): void {
        this.protocolVersion = r.i32be();

        const payloadLen = r.varUInt();
        const inner = new BinaryReader(r.bytes(payloadLen));

        const authLen = inner.i32le();
        this.authInfoJson = inner.bytes(authLen).toString('utf8');

        const clientLen = inner.i32le();
        this.clientDataJwt = inner.bytes(clientLen).toString('utf8');
    }

    write(w: BinaryWriter, protocol: number): void {
        w.i32be(this.protocolVersion);

        const authBuf = Buffer.from(this.authInfoJson, 'utf8');
        const clientBuf = Buffer.from(this.clientDataJwt, 'utf8');

        const inner = new BinaryWriter(8 + authBuf.length + clientBuf.length);
        inner.i32le(authBuf.length);
        inner.bytes(authBuf);
        inner.i32le(clientBuf.length);
        inner.bytes(clientBuf);

        const payload = inner.toBuffer();

        w.varUInt(payload.length);
        w.bytes(payload);
    }
}

registerPacket(PacketIds.Login, LoginPacket);
