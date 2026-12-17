import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import {
    type ItemInstance,
    readItemNew,
    readItemOld,
    writeItemNew,
    writeItemOld,
} from '../codec/item-codec.js';

export class InventoryContentPacket implements Packet {
    readonly pid = PacketIds.InventoryContent;

    containerId = 0;
    contents: ItemInstance[] = [];
    containerName = 0;
    dynamicContainerId: number | null = null;
    storageItem: ItemInstance | null = null;

    read(r: BinaryReader, protocol: number): void {
        const useNewItem = protocol >= ProtocolVersions.Latest;

        this.containerId = r.varUInt();
        const count = r.varUInt();
        this.contents = [];
        for (let i = 0; i < count; i++) {
            this.contents.push(useNewItem ? readItemNew(r) : readItemOld(r));
        }

        this.containerName = r.u8();
        this.dynamicContainerId = r.bool() ? r.u32le() : null;

        this.storageItem = useNewItem ? readItemNew(r) : readItemOld(r);
    }

    write(w: BinaryWriter, protocol: number): void {
        const useNewItem = protocol >= ProtocolVersions.Latest;

        w.varUInt(this.containerId);
        w.varUInt(this.contents.length);
        for (const item of this.contents) {
            if (useNewItem) {
                writeItemNew(w, item, protocol);
            } else {
                writeItemOld(w, item, protocol);
            }
        }

        w.u8(this.containerName);
        if (this.dynamicContainerId !== null) {
            w.bool(true);
            w.u32le(this.dynamicContainerId);
        } else {
            w.bool(false);
        }

        if (this.storageItem) {
            if (useNewItem) {
                writeItemNew(w, this.storageItem, protocol);
            } else {
                writeItemOld(w, this.storageItem, protocol);
            }
        }
    }
}

registerPacket(PacketIds.InventoryContent, InventoryContentPacket);
