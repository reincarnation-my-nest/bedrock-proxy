import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';
import { mapBlockIdToLatest } from '../block-mapper.js';
import {
    AIR_ITEM,
    type ItemInstance,
    readItemNew,
    readItemOld,
    writeItemNew,
    writeItemOld,
} from '../codec/item-codec.js';

export class MobEquipmentPacket implements Packet {
    readonly pid = PacketIds.MobEquipment;
    runtimeEntityId = 0n;
    item: ItemInstance = { ...AIR_ITEM };
    inventorySlot = 0;
    hotbarSlot = 0;
    containerId = 0;

    read(r: BinaryReader, protocol: number): void {
        this.runtimeEntityId = r.varUInt64();
        this.item = protocol > ProtocolVersions.Protocol1_26_10
            ? readItemNew(r, protocol)
            : readItemOld(r);

        if (protocol < ProtocolVersions.Latest && this.item.blockRuntimeId !== 0) {
            this.item.blockRuntimeId = mapBlockIdToLatest(this.item.blockRuntimeId, protocol);
        }

        this.inventorySlot = r.u8();
        this.hotbarSlot = r.u8();
        this.containerId = r.i8();
    }

    write(w: BinaryWriter, protocol: number): void {
        w.varUInt64(this.runtimeEntityId);
        if (protocol > ProtocolVersions.Protocol1_26_10) {
            writeItemNew(w, this.item, protocol);
        } else {
            writeItemOld(w, this.item, protocol);
        }
        w.u8(this.inventorySlot);
        w.u8(this.hotbarSlot);
        w.i8(this.containerId);
    }
}

registerPacket(PacketIds.MobEquipment, MobEquipmentPacket);
