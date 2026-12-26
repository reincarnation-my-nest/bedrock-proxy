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

export class MobArmorEquipmentPacket implements Packet {
    readonly pid = PacketIds.MobArmorEquipment;
    runtimeEntityId = 0n;
    helmet: ItemInstance = { ...AIR_ITEM };
    chestplate: ItemInstance = { ...AIR_ITEM };
    leggings: ItemInstance = { ...AIR_ITEM };
    boots: ItemInstance = { ...AIR_ITEM };
    body: ItemInstance = { ...AIR_ITEM };

    read(r: BinaryReader, protocol: number): void {
        const useNew = protocol >= ProtocolVersions.Protocol1_26_30;
        this.runtimeEntityId = r.varUInt64();
        this.helmet = useNew ? readItemNew(r, protocol) : readItemOld(r);
        this.chestplate = useNew ? readItemNew(r, protocol) : readItemOld(r);
        this.leggings = useNew ? readItemNew(r, protocol) : readItemOld(r);
        this.boots = useNew ? readItemNew(r, protocol) : readItemOld(r);
        this.body = useNew ? readItemNew(r, protocol) : readItemOld(r);
    }

    write(w: BinaryWriter, protocol: number): void {
        const useNew = protocol >= ProtocolVersions.Protocol1_26_30;
        w.varUInt64(this.runtimeEntityId);
        if (useNew) {
            writeItemNew(w, this.helmet, protocol);
            writeItemNew(w, this.chestplate, protocol);
            writeItemNew(w, this.leggings, protocol);
            writeItemNew(w, this.boots, protocol);
            writeItemNew(w, this.body, protocol);
        } else {
            writeItemOld(w, this.helmet, protocol);
            writeItemOld(w, this.chestplate, protocol);
            writeItemOld(w, this.leggings, protocol);
            writeItemOld(w, this.boots, protocol);
            writeItemOld(w, this.body, protocol);
        }
    }
}

registerPacket(PacketIds.MobArmorEquipment, MobArmorEquipmentPacket);
