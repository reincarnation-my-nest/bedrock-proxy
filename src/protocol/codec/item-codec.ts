import type { BinaryReader, BinaryWriter } from './binary.js';
import { mapBlockId } from '../block-mapper.js'
import { ProtocolVersions } from '../versions.js';

export interface ItemInstance {
    networkId: number;
    count: number;
    metadataValue: number;
    hasNetId: boolean;
    netIdExtra: number;
    stackNetworkId: number;
    blockRuntimeId: number;
    extraData: Buffer;
}

export const AIR_ITEM: ItemInstance = {
    networkId: 0,
    count: 0,
    metadataValue: 0,
    hasNetId: false,
    netIdExtra: 0,
    stackNetworkId: 0,
    blockRuntimeId: 0,
    extraData: Buffer.alloc(0),
};

export function readItemNew(r: BinaryReader, protocol: number = ProtocolVersions.Latest): ItemInstance {
    const networkId = r.i16le();
    const count = r.u16le();
    const metadataValue = r.varUInt();
    const hasNetId = r.bool();

    let netIdExtra = 0;
    let stackNetworkId = 0;
    if (hasNetId) {
        if (protocol < ProtocolVersions.Protocol1_26_40) {
            netIdExtra = r.varUInt();
        }
        stackNetworkId = r.varInt();
    }

    const blockRuntimeId = r.varUInt();
    const extraLen = r.varUInt();
    const extraData = extraLen > 0 ? r.bytes(extraLen) : Buffer.alloc(0);

    return {
        networkId,
        count,
        metadataValue,
        hasNetId,
        netIdExtra,
        stackNetworkId,
        blockRuntimeId,
        extraData,
    };
}

export function writeItemNew(w: BinaryWriter, item: ItemInstance, protocol: number = ProtocolVersions.Latest): void {
    w.i16le(item.networkId);
    w.u16le(item.count);
    w.varUInt(item.metadataValue);
    w.bool(item.hasNetId);

    if (item.hasNetId) {
        if (protocol < ProtocolVersions.Protocol1_26_40) {
            w.varUInt(item.netIdExtra);
        }
        w.varInt(item.stackNetworkId);
    }

    w.varUInt(item.networkId === 0 ? 0 : mapBlockId(item.blockRuntimeId, protocol));
    w.varUInt(item.extraData.length);
    if (item.extraData.length > 0) {
        w.bytes(item.extraData);
    }
}


export function readItemOld(r: BinaryReader): ItemInstance {
    const networkId = r.varInt();
    if (networkId === 0) {
        return { ...AIR_ITEM };
    }

    const count = r.u16le();
    const metadataValue = r.varUInt();
    const hasNetId = r.bool();
    const stackNetworkId = hasNetId ? r.varInt() : 0;
    const blockRuntimeId = r.varInt();
    const extraLen = r.varUInt();
    const extraData = extraLen > 0 ? r.bytes(extraLen) : Buffer.alloc(0);

    return {
        networkId,
        count,
        metadataValue,
        hasNetId,
        stackNetworkId,
        blockRuntimeId,
        extraData,
    };
}

export function writeItemOld(w: BinaryWriter, item: ItemInstance, protocol: number): void {
    w.varInt(item.networkId);
    if (item.networkId === 0) {
        return;
    }

    w.u16le(item.count);
    w.varUInt(item.metadataValue);
    w.bool(item.hasNetId);

    if (item.hasNetId) {
        w.varInt(item.stackNetworkId);
    }

    w.varInt(mapBlockId(item.blockRuntimeId, protocol));

    w.varUInt(item.extraData.length);
    if (item.extraData.length > 0) {
        w.bytes(item.extraData);
    }
}
