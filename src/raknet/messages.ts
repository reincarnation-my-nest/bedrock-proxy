import { Reader, Writer } from "./binary.js";
import { Address } from "./address.js";
import * as ID from "./message-ids.js";

function expectId(r: Reader, id: number): void {
    const got = r.u8();
    if (got !== id)
        throw new Error(
            `Unexpected packet id 0x${got.toString(16)}, expected 0x${id.toString(16)}`,
        );
}

function readMagic(r: Reader): void {
    if (!r.bytes(16).equals(ID.UNCONNECTED_SEQUENCE))
        throw new Error("Bad RakNet magic");
}

function writeInternalAddresses(w: Writer): void {
    Address.of("127.0.0.1", 0).write(w);
    for (let i = 1; i < 20; i++) Address.of("0.0.0.0", 0).write(w);
}

export class UnconnectedPing {
    pingTime = 0n;
    clientGUID = 0n;

    marshal(openConnections = false): Buffer {
        const w = new Writer(33);
        w.u8(
            openConnections
                ? ID.ID_UNCONNECTED_PING_OPEN_CONNECTIONS
                : ID.ID_UNCONNECTED_PING,
        );
        w.u64(this.pingTime);
        w.bytes(ID.UNCONNECTED_SEQUENCE);
        w.u64(this.clientGUID);
        return w.toBuffer();
    }

    static unmarshal(buf: Buffer): UnconnectedPing {
        const r = new Reader(buf);
        r.u8();
        const p = new UnconnectedPing();
        p.pingTime = r.u64();
        readMagic(r);
        p.clientGUID = r.u64();
        return p;
    }
}

export class UnconnectedPong {
    pingTime = 0n;
    serverGUID = 0n;
    data: Buffer = Buffer.alloc(0);

    marshal(): Buffer {
        const w = new Writer(35 + this.data.length);
        w.u8(ID.ID_UNCONNECTED_PONG);
        w.u64(this.pingTime);
        w.u64(this.serverGUID);
        w.bytes(ID.UNCONNECTED_SEQUENCE);
        w.u16(this.data.length);
        w.bytes(this.data);
        return w.toBuffer();
    }

    static unmarshal(buf: Buffer): UnconnectedPong {
        const r = new Reader(buf);
        expectId(r, ID.ID_UNCONNECTED_PONG);
        const p = new UnconnectedPong();
        p.pingTime = r.u64();
        p.serverGUID = r.u64();
        readMagic(r);
        p.data = r.bytes(r.u16());
        return p;
    }
}

export class OpenConnectionRequest1 {
    protocol = ID.RAKNET_PROTOCOL;
    mtu = 0;

    marshal(): Buffer {
        const b = Buffer.alloc(this.mtu - 28);
        b[0] = ID.ID_OPEN_CONNECTION_REQUEST_1;
        ID.UNCONNECTED_SEQUENCE.copy(b, 1);
        b[17] = this.protocol;
        return b;
    }

    static unmarshal(buf: Buffer): OpenConnectionRequest1 {
        const r = new Reader(buf);
        expectId(r, ID.ID_OPEN_CONNECTION_REQUEST_1);
        readMagic(r);
        const p = new OpenConnectionRequest1();
        p.protocol = r.u8();
        p.mtu = buf.length + 28;
        return p;
    }
}

export class OpenConnectionReply1 {
    serverGUID = 0n;
    serverHasSecurity = false;
    cookie = 0;
    mtu = 0;

    marshal(): Buffer {
        const w = new Writer(32);
        w.u8(ID.ID_OPEN_CONNECTION_REPLY_1);
        w.bytes(ID.UNCONNECTED_SEQUENCE);
        w.u64(this.serverGUID);
        if (this.serverHasSecurity) {
            w.u8(1);
            w.u32(this.cookie);
        } else w.u8(0);
        w.u16(this.mtu);
        return w.toBuffer();
    }

    static unmarshal(buf: Buffer): OpenConnectionReply1 {
        const r = new Reader(buf);
        expectId(r, ID.ID_OPEN_CONNECTION_REPLY_1);
        readMagic(r);
        const p = new OpenConnectionReply1();
        p.serverGUID = r.u64();
        p.serverHasSecurity = r.u8() !== 0;
        if (p.serverHasSecurity) p.cookie = r.u32();
        p.mtu = r.u16();
        return p;
    }
}

export class OpenConnectionRequest2 {
    serverAddress = new Address();
    mtu = 0;
    clientGUID = 0n;
    serverHasSecurity = false;
    cookie = 0;

    marshal(): Buffer {
        const w = new Writer(64);
        w.u8(ID.ID_OPEN_CONNECTION_REQUEST_2);
        w.bytes(ID.UNCONNECTED_SEQUENCE);
        if (this.serverHasSecurity) {
            w.u32(this.cookie);
            w.u8(0);
        }
        this.serverAddress.write(w);
        w.u16(this.mtu);
        w.u64(this.clientGUID);
        return w.toBuffer();
    }

    static unmarshal(buf: Buffer, hasSecurity = false): OpenConnectionRequest2 {
        const r = new Reader(buf);
        expectId(r, ID.ID_OPEN_CONNECTION_REQUEST_2);
        readMagic(r);
        const p = new OpenConnectionRequest2();
        p.serverHasSecurity = hasSecurity;
        if (hasSecurity) {
            p.cookie = r.u32();
            r.skip(1);
        }
        p.serverAddress = Address.read(r);
        p.mtu = r.u16();
        p.clientGUID = r.u64();
        return p;
    }
}

export class OpenConnectionReply2 {
    serverGUID = 0n;
    clientAddress = new Address();
    mtu = 0;
    encryption = false;

    marshal(): Buffer {
        const w = new Writer(48);
        w.u8(ID.ID_OPEN_CONNECTION_REPLY_2);
        w.bytes(ID.UNCONNECTED_SEQUENCE);
        w.u64(this.serverGUID);
        this.clientAddress.write(w);
        w.u16(this.mtu);
        w.u8(this.encryption ? 1 : 0);
        return w.toBuffer();
    }

    static unmarshal(buf: Buffer): OpenConnectionReply2 {
        const r = new Reader(buf);
        expectId(r, ID.ID_OPEN_CONNECTION_REPLY_2);
        readMagic(r);
        const p = new OpenConnectionReply2();
        p.serverGUID = r.u64();
        p.clientAddress = Address.read(r);
        p.mtu = r.u16();
        p.encryption = r.u8() !== 0;
        return p;
    }
}

export function marshalOffline(id: number, serverGUID: bigint): Buffer {
    const w = new Writer(25);
    w.u8(id);
    w.bytes(ID.UNCONNECTED_SEQUENCE);
    w.u64(serverGUID);
    return w.toBuffer();
}

export function marshalIncompatibleProtocol(
    protocol: number,
    serverGUID: bigint,
): Buffer {
    const w = new Writer(26);
    w.u8(ID.ID_INCOMPATIBLE_PROTOCOL_VERSION);
    w.u8(protocol);
    w.bytes(ID.UNCONNECTED_SEQUENCE);
    w.u64(serverGUID);
    return w.toBuffer();
}

export class ConnectionRequest {
    clientGUID = 0n;
    requestTime = 0n;

    marshal(): Buffer {
        const w = new Writer(18);
        w.u8(ID.ID_CONNECTION_REQUEST);
        w.u64(this.clientGUID);
        w.u64(this.requestTime);
        w.u8(0);
        return w.toBuffer();
    }

    static unmarshal(buf: Buffer): ConnectionRequest {
        const r = new Reader(buf);
        expectId(r, ID.ID_CONNECTION_REQUEST);
        const p = new ConnectionRequest();
        p.clientGUID = r.u64();
        p.requestTime = r.u64();
        return p;
    }
}

export class ConnectionRequestAccepted {
    clientAddress = new Address();
    systemIndex = 0;
    requestTime = 0n;
    acceptedTime = 0n;

    marshal(): Buffer {
        const w = new Writer(256);
        w.u8(ID.ID_CONNECTION_REQUEST_ACCEPTED);
        this.clientAddress.write(w);
        w.u16(this.systemIndex);
        writeInternalAddresses(w);
        w.u64(this.requestTime);
        w.u64(this.acceptedTime);
        return w.toBuffer();
    }

    static unmarshal(buf: Buffer): ConnectionRequestAccepted {
        const r = new Reader(buf);
        expectId(r, ID.ID_CONNECTION_REQUEST_ACCEPTED);
        const p = new ConnectionRequestAccepted();
        p.clientAddress = Address.read(r);
        p.systemIndex = r.u16();
        while (r.remaining() > 16) Address.read(r);
        p.requestTime = r.u64();
        p.acceptedTime = r.u64();
        return p;
    }
}

export class NewIncomingConnection {
    serverAddress = new Address();
    requestTime = 0n;
    acceptedTime = 0n;

    marshal(): Buffer {
        const w = new Writer(256);
        w.u8(ID.ID_NEW_INCOMING_CONNECTION);
        this.serverAddress.write(w);
        writeInternalAddresses(w);
        w.u64(this.requestTime);
        w.u64(this.acceptedTime);
        return w.toBuffer();
    }
}
