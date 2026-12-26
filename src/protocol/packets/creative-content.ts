import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { mapBlockId } from '../block-mapper.js';
import { AIR_ITEM, type ItemInstance } from '../codec/item-codec.js';

interface CreativeGroup {
    category: number;
    name: string;
    icon: ItemInstance;
}

interface CreativeItem {
    creativeItemNetworkId: number;
    item: ItemInstance;
    groupIndex: number;
}

function readCreativeItemStack(r: BinaryReader, isV2168: boolean): ItemInstance {
    const networkId = r.varInt();
    if (!isV2168 && networkId === 0) {
        return { ...AIR_ITEM };
    }
    const count = r.u16le();
    const metadataValue = r.varUInt();
    const blockRuntimeId = r.varInt();
    const extraLen = r.varUInt();
    const extraData = extraLen > 0 ? r.bytes(extraLen) : Buffer.alloc(0);

    return {
        networkId,
        count,
        metadataValue,
        hasNetId: false,
        stackNetworkId: 0,
        blockRuntimeId,
        extraData,
    };
}

function writeCreativeItemStack(w: BinaryWriter, item: ItemInstance, protocol: number): void {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    w.varInt(item.networkId);
    if (!isV2168 && item.networkId === 0) {
        return;
    }
    w.u16le(item.count);
    w.varUInt(item.metadataValue);
    w.varInt(mapBlockId(item.blockRuntimeId, protocol));
    w.varUInt(item.extraData.length);
    if (item.extraData.length > 0) {
        w.bytes(item.extraData);
    }
}

export class CreativeContentPacket implements Packet {
    readonly pid = PacketIds.CreativeContent;
    groups: CreativeGroup[] = [];
    items: CreativeItem[] = [];

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        const groupCount = r.varUInt();
        this.groups = [];
        for (let i = 0; i < groupCount; i++) {
            const category = isV2168 ? r.u8() : r.i32le();
            const name = r.string();
            const icon = readCreativeItemStack(r, isV2168);
            this.groups.push({ category, name, icon });
        }

        const itemCount = r.varUInt();

        this.items = [];
        for (let i = 0; i < itemCount; i++) {
            const creativeItemNetworkId = r.varUInt();
            const item = readCreativeItemStack(r, isV2168);
            const groupIndex = r.varUInt();
            this.items.push({ creativeItemNetworkId, item, groupIndex });
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;

        w.varUInt(this.groups.length);
        for (const g of this.groups) {
            if (isV2168) w.u8(g.category);
            else w.i32le(g.category);
            w.string(g.name);
            writeCreativeItemStack(w, g.icon, protocol);
        }

        w.varUInt(this.items.length);
        for (const it of this.items) {
            w.varUInt(it.creativeItemNetworkId);
            writeCreativeItemStack(w, it.item, protocol);
            w.varUInt(it.groupIndex);
        }
    }
}

registerPacket(PacketIds.CreativeContent, CreativeContentPacket);
