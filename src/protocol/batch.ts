import { deflateRawSync, inflateRawSync, inflateSync } from 'node:zlib';
import { BinaryReader, BinaryWriter } from './binary.js';
import type { Packet } from './packets/packet.js';
import { readFrame, writeFrame } from './packets/registry.js';
import { NetworkSettingsPacket, CompressionAlgorithm } from './packets/network-settings.js';
import { RequestNetworkSettingsPacket } from './packets/request-network-settings.js';

const BATCH_MAGIC = 0xfe;
const ALGO_DEFLATE = 0x00;
const ALGO_SNAPPY = 0x01;
const ALGO_NONE = 0xff;

export interface CompressionState {
    enabled: boolean;
    threshold: number;
    algorithm: number;
}

export const INITIAL: CompressionState = {
    enabled: false,
    threshold: 0,
    algorithm: CompressionAlgorithm.Deflate,
};

export const AFTER_REQUEST: CompressionState = {
    enabled: true,
    threshold: 256,
    algorithm: CompressionAlgorithm.Deflate,
};

export function algoName(a: number): string {
    switch (a) {
        case CompressionAlgorithm.Deflate: return 'Deflate';
        case CompressionAlgorithm.Snappy:  return 'Snappy';
        case CompressionAlgorithm.None:    return 'None';
        default: return `unknown(0x${a.toString(16)})`;
    }
}

export function isBatch(data: Buffer): boolean {
    return data.length > 0 && data[0] === BATCH_MAGIC;
}

export interface DecodedBatch {
    packets: Packet[];
    newState: CompressionState;
}

export function decodeBatch(data: Buffer, state: CompressionState, protocol: number): DecodedBatch {
    let payload: Buffer;

    if (!state.enabled) {
        payload = data.subarray(1);
    } else {
        if (data.length < 2) throw new Error('Batch too short (missing algorithm byte)');
        const algo = data[1];
        payload = decompress(data.subarray(2), algo);
    }

    const r = new BinaryReader(payload);
    const packets: Packet[] = [];
    while (!r.eof) {
        const frameStart = r.offset;
        try {
            const pkt = readFrame(r, protocol);
            packets.push(pkt);
        } catch (err) {
            console.log(
                '[batch-error] offset:', frameStart,
                'total:', payload.length,
                'hex:', payload.subarray(frameStart, frameStart + 32).toString('hex')
            );
            throw err;
        }
    }


    let newState = state;
    for (const p of packets) {
        if (p instanceof RequestNetworkSettingsPacket && !newState.enabled) {
            newState = { ...AFTER_REQUEST };
        }
        if (p instanceof NetworkSettingsPacket) {
            newState = {
                enabled: true,
                threshold: p.compressionThreshold,
                algorithm: p.compressionAlgorithm,
            };
        }
    }
    return { packets, newState };
}

export function encodeBatch(packets: Packet[], state: CompressionState, protocol: number): Buffer {
    const w = new BinaryWriter(256);
    for (const p of packets) writeFrame(w, p, protocol);
    const raw = w.toBuffer();

    if (!state.enabled) {
        const out = Buffer.allocUnsafe(raw.length + 1);
        out[0] = BATCH_MAGIC;
        raw.copy(out, 1);
        return out;
    }

    let algo: number = ALGO_NONE;
    let payload = raw;

    if (state.algorithm === CompressionAlgorithm.Deflate && raw.length >= state.threshold) {
        payload = deflateRawSync(raw);
        algo = ALGO_DEFLATE;
    } else if (state.algorithm === CompressionAlgorithm.Snappy && raw.length >= state.threshold) {
        throw new Error('Snappy compression not implemented');
    }

    const out = Buffer.allocUnsafe(payload.length + 2);
    out[0] = BATCH_MAGIC;
    out[1] = algo;
    payload.copy(out, 2);
    return out;
}

function decompress(body: Buffer, algo: number): Buffer {
    switch (algo) {
        case ALGO_DEFLATE:
            try { return inflateRawSync(body); }
            catch (eRaw) {
                try { return inflateSync(body); }
                catch { throw eRaw as Error; }
            }
        case ALGO_NONE:
            return body;
        case ALGO_SNAPPY:
            throw new Error('Snappy decompression not implemented');
        default:
            throw new Error(`Unknown compression algorithm: 0x${algo.toString(16)}`);
    }
}
