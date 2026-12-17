import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export class ClientCacheBlobStatusPacket implements Packet {
    readonly pid = PacketIds.ClientCacheBlobStatus;
    missHashes: bigint[] = [];
    hitHashes: bigint[] = [];

    read(r: BinaryReader, protocol: number): void {
        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            const missLen = r.varUInt();
            this.missHashes = [];
            for (let i = 0; i < missLen; i++) this.missHashes.push(r.u64le());

            const hitLen = r.varUInt();
            this.hitHashes = [];
            for (let i = 0; i < hitLen; i++) this.hitHashes.push(r.u64le());
        } else {
            const missLen = r.varUInt();
            const hitLen = r.varUInt();
            this.missHashes = [];
            for (let i = 0; i < missLen; i++) this.missHashes.push(r.u64le());

            this.hitHashes = [];
            for (let i = 0; i < hitLen; i++) this.hitHashes.push(r.u64le());
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            w.varUInt(this.missHashes.length);
            for (const h of this.missHashes) w.u64le(h);

            w.varUInt(this.hitHashes.length);
            for (const h of this.hitHashes) w.u64le(h);
        } else {
            w.varUInt(this.missHashes.length);
            w.varUInt(this.hitHashes.length);
            for (const h of this.missHashes) w.u64le(h);
            for (const h of this.hitHashes) w.u64le(h);
        }
    }
}

registerPacket(PacketIds.ClientCacheBlobStatus, ClientCacheBlobStatusPacket);
