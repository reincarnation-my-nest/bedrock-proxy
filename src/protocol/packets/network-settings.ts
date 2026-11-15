import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';

export enum CompressionAlgorithm {
    Deflate = 0,
    Snappy  = 1,
    None    = 0xffff,
}

export class NetworkSettingsPacket implements Packet {
    readonly pid = PacketIds.NetworkSettings;
    compressionThreshold = 0;
    compressionAlgorithm: CompressionAlgorithm = CompressionAlgorithm.Deflate;
    clientThrottleEnabled = false;
    clientThrottleThreshold = 0;
    clientThrottleScalar = 0;

    read(r: BinaryReader, protocol: number): void {
        this.compressionThreshold = r.u16le();
        this.compressionAlgorithm = r.u16le() as CompressionAlgorithm;
        this.clientThrottleEnabled = r.bool();
        this.clientThrottleThreshold = r.u8();
        this.clientThrottleScalar = r.f32le();
    }

    write(w: BinaryWriter, protocol: number): void {
        w.u16le(this.compressionThreshold);
        w.u16le(this.compressionAlgorithm);
        w.bool(this.clientThrottleEnabled);
        w.u8(this.clientThrottleThreshold);
        w.f32le(this.clientThrottleScalar);
    }
}

registerPacket(PacketIds.NetworkSettings, NetworkSettingsPacket);
