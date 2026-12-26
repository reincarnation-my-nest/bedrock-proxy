import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import {
    AIR_ITEM,
    type ItemInstance,
    readItemNew,
    readItemOld,
    writeItemNew,
    writeItemOld,
} from '../codec/item-codec.js';

export interface FullContainerName {
    containerId: number;
    dynamicId: number | null;
}

function readFullContainerName(r: BinaryReader): FullContainerName {
    const containerId = r.u8();
    const dynamicId = r.bool() ? r.u32le() : null;
    return { containerId, dynamicId };
}

function writeFullContainerName(w: BinaryWriter, data: FullContainerName): void {
    w.u8(data.containerId);
    if (data.dynamicId !== null) {
        w.bool(true);
        w.u32le(data.dynamicId);
    } else {
        w.bool(false);
    }
}

export class InventorySlotPacket implements Packet {
    readonly pid = PacketIds.InventorySlot;
    containerId = 0;
    slot = 0;
    containerNameData: FullContainerName | null = null;
    storageItem: ItemInstance | null = null;
    item: ItemInstance = { ...AIR_ITEM };

    read(r: BinaryReader, protocol: number): void {
        this.containerId = r.varUInt();
        this.slot = r.varUInt();

        if (protocol > ProtocolVersions.Protocol1_26_10) {
            this.containerNameData = r.bool() ? readFullContainerName(r) : null;
            this.storageItem = r.bool() ? readItemNew(r, protocol) : null;
            this.item = readItemNew(r, protocol);
        } else {
            this.containerNameData = readFullContainerName(r);
            this.storageItem = readItemOld(r);
            this.item = readItemOld(r);
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varUInt(this.containerId);
        w.varUInt(this.slot);

        if (protocol > ProtocolVersions.Protocol1_26_10) {
            if (this.containerNameData !== null) {
                w.bool(true);
                writeFullContainerName(w, this.containerNameData);
            } else {
                w.bool(false);
            }

            if (this.storageItem !== null) {
                w.bool(true);
                writeItemNew(w, this.storageItem, protocol);
            } else {
                w.bool(false);
            }

            writeItemNew(w, this.item, protocol);
        } else {
            writeFullContainerName(w, this.containerNameData ?? { containerId: 0, dynamicId: null });
            writeItemOld(w, this.storageItem ?? { ...AIR_ITEM }, protocol);
            writeItemOld(w, this.item, protocol);
        }
    }
}

registerPacket(PacketIds.InventorySlot, InventorySlotPacket);
