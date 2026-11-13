import type { Conn } from './raknet/conn.js';

export function bridge(client: Conn, server: Conn): void {
    client.on('data', (data: Buffer) => server.write(data));
    server.on('data', (data: Buffer) => client.write(data));
    client.on('close', () => server.close('client closed'));
    server.on('close', () => client.close('server closed'));
    if (client.closed) server.close('client closed');
    if (server.closed) client.close('server closed');
}
