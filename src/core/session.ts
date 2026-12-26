import type { Endpoint } from '../raknet/conn.js';
import type { Conn } from '../raknet/conn.js';
import type { NetherNetConn } from '../nethernet/conn.js';
import type { ServerNetherNetConn } from '../nethernet/listener.js';

export type AnyConn = Conn | NetherNetConn | ServerNetherNetConn;

export interface ClientSession {
    remote: string;
    protocol: number;
    displayName: string | null;
    connectedAt: number;
    encryptionEnabled: boolean;
    compressionEnabled: boolean;
    disconnectSide: 'client' | 'server' | 'unknown';
    clientConn: AnyConn | null;
}

export class SessionManager {
    private sessions = new Map<string, ClientSession>();

    create(remote: Endpoint, protocol: number, clientConn: AnyConn | null): ClientSession {
        const key = `${remote.address}:${remote.port}`;
        const session: ClientSession = {
            remote: key,
            protocol,
            displayName: null,
            connectedAt: Date.now(),
            encryptionEnabled: false,
            compressionEnabled: false,
            disconnectSide: 'unknown',
            clientConn,
        };
        this.sessions.set(key, session);
        return session;
    }

    get(remote: Endpoint): ClientSession | undefined {
        return this.sessions.get(`${remote.address}:${remote.port}`);
    }

    findByNick(nick: string): ClientSession | undefined {
        const lower = nick.toLowerCase();
        for (const s of this.sessions.values()) {
            if (s.displayName?.toLowerCase() === lower) return s;
        }
        return undefined;
    }

    updateNick(remote: Endpoint, nick: string): void {
        const session = this.get(remote);
        if (session) session.displayName = nick;
    }

    updateProtocol(remote: Endpoint, protocol: number): void {
        const session = this.get(remote);
        if (session) session.protocol = protocol;
    }

    markEncryption(remote: Endpoint): void {
        const session = this.get(remote);
        if (session) session.encryptionEnabled = true;
    }

    markCompression(remote: Endpoint): void {
        const session = this.get(remote);
        if (session) session.compressionEnabled = true;
    }

    setDisconnectSide(remote: Endpoint, side: 'client' | 'server'): void {
        const session = this.get(remote);
        if (session) session.disconnectSide = side;
    }

    remove(remote: Endpoint): ClientSession | undefined {
        const key = `${remote.address}:${remote.port}`;
        const session = this.sessions.get(key);
        this.sessions.delete(key);
        return session;
    }

    getAll(): ClientSession[] {
        return Array.from(this.sessions.values());
    }

    get count(): number {
        return this.sessions.size;
    }
}

export const sessionManager = new SessionManager();
