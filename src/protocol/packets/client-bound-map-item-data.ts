import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

export interface MapTrackedObject {
    type: number; // 0 = entity, 1 = block
    entityId: bigint | null;
    blockPos: [number, number, number] | null;
}

export interface MapDecoration {
    type: number;
    rotation: number;
    x: number;
    y: number;
    label: string;
    color: number;
}

function argbLeToVarRgba(argb: number): number {
    const a = argb & 0xff;
    const r = (argb >>> 8) & 0xff;
    const g = (argb >>> 16) & 0xff;
    const b = (argb >>> 24) & 0xff;
    return (r | (g << 8) | (b << 16) | (a << 24)) >>> 0;
}

function varRgbaToArgbLe(rgba: number): number {
    const r = rgba & 0xff;
    const g = (rgba >>> 8) & 0xff;
    const b = (rgba >>> 16) & 0xff;
    const a = (rgba >>> 24) & 0xff;
    return (a | (r << 8) | (g << 16) | (b << 24)) | 0;
}

export class ClientBoundMapItemDataPacket implements Packet {
    readonly pid = PacketIds.ClientBoundMapItemData;
    mapId = 0n;
    dimension = 0;
    locked = false;
    origin: [number, number, number] = [0, 0, 0];

    mapsIncludedIn: bigint[] | null = null;
    scale: number | null = null;
    trackedObjects: MapTrackedObject[] | null = null;
    decorations: MapDecoration[] | null = null;
    width: number | null = null;
    height: number | null = null;
    xOffset: number | null = null;
    yOffset: number | null = null;
    pixels: number[] | null = null;

    read(r: BinaryReader, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        this.mapId = r.varInt64();

        if (isV2168) {
            this.dimension = r.u8();
            this.locked = r.bool();
            this.origin = [r.varInt(), r.varInt(), r.varInt()];

            this.mapsIncludedIn = r.bool()
                ? Array.from({ length: r.varUInt() }, () => r.varInt64())
                : null;
            this.scale = r.bool() ? r.u8() : null;

            this.trackedObjects = r.bool()
                ? Array.from({ length: r.varUInt() }, () => {
                    const type = r.i32le();
                    const entityId = r.bool() ? r.varInt64() : null;
                    const blockPos: [number, number, number] | null = r.bool()
                        ? [r.varInt(), r.varInt(), r.varInt()]
                        : null;
                    return { type, entityId, blockPos };
                })
                : null;

            this.decorations = r.bool()
                ? Array.from({ length: r.varUInt() }, () => ({
                    type: r.u8(),
                    rotation: r.u8(),
                    x: r.u8(),
                    y: r.u8(),
                    label: r.string(),
                    color: r.i32le(),
                }))
                : null;

            this.width = r.bool() ? r.varInt() : null;
            this.height = r.bool() ? r.varInt() : null;
            this.xOffset = r.bool() ? r.varInt() : null;
            this.yOffset = r.bool() ? r.varInt() : null;
            this.pixels = r.bool()
                ? Array.from({ length: r.varUInt() }, () => r.i32le())
                : null;
            return;
        }

        const flags = r.varUInt();
        this.dimension = r.u8();
        this.locked = r.bool();
        this.origin = [r.varInt(), r.varInt(), r.varInt()];

        this.mapsIncludedIn = (flags & 0x08) !== 0
            ? Array.from({ length: r.varUInt() }, () => r.varInt64())
            : null;

        this.scale = (flags & (0x08 | 0x04 | 0x02)) !== 0 ? r.u8() : null;

        if ((flags & 0x04) !== 0) {
            this.trackedObjects = Array.from({ length: r.varUInt() }, () => {
                const type = r.i32le();
                if (type === 0) {
                    return { type, entityId: r.varInt64(), blockPos: null };
                }
                return { type, entityId: null, blockPos: [r.varInt(), r.varInt(), r.varInt()] };
            });
            this.decorations = Array.from({ length: r.varUInt() }, () => ({
                type: r.u8(),
                rotation: r.u8(),
                x: r.u8(),
                y: r.u8(),
                label: r.string(),
                color: varRgbaToArgbLe(r.varUInt()),
            }));
        } else {
            this.trackedObjects = null;
            this.decorations = null;
        }

        if ((flags & 0x02) !== 0) {
            this.width = r.varInt();
            this.height = r.varInt();
            this.xOffset = r.varInt();
            this.yOffset = r.varInt();
            this.pixels = Array.from({ length: r.varUInt() }, () => varRgbaToArgbLe(r.varUInt()));
        } else {
            this.width = null;
            this.height = null;
            this.xOffset = null;
            this.yOffset = null;
            this.pixels = null;
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
        w.varInt64(this.mapId);

        if (isV2168) {
            w.u8(this.dimension);
            w.bool(this.locked);
            w.varInt(this.origin[0]);
            w.varInt(this.origin[1]);
            w.varInt(this.origin[2]);

            if (this.mapsIncludedIn !== null) {
                w.bool(true);
                w.varUInt(this.mapsIncludedIn.length);
                for (const id of this.mapsIncludedIn) w.varInt64(id);
            } else w.bool(false);

            if (this.scale !== null) {
                w.bool(true);
                w.u8(this.scale);
            } else w.bool(false);

            if (this.trackedObjects !== null) {
                w.bool(true);
                w.varUInt(this.trackedObjects.length);
                for (const obj of this.trackedObjects) {
                    w.i32le(obj.type);
                    if (obj.entityId !== null) { w.bool(true); w.varInt64(obj.entityId); } else w.bool(false);
                    if (obj.blockPos !== null) {
                        w.bool(true);
                        w.varInt(obj.blockPos[0]);
                        w.varInt(obj.blockPos[1]);
                        w.varInt(obj.blockPos[2]);
                    } else w.bool(false);
                }
            } else w.bool(false);

            if (this.decorations !== null) {
                w.bool(true);
                w.varUInt(this.decorations.length);
                for (const d of this.decorations) {
                    w.u8(d.type);
                    w.u8(d.rotation);
                    w.u8(d.x);
                    w.u8(d.y);
                    w.string(d.label);
                    w.i32le(d.color);
                }
            } else w.bool(false);

            if (this.width !== null) { w.bool(true); w.varInt(this.width); } else w.bool(false);
            if (this.height !== null) { w.bool(true); w.varInt(this.height); } else w.bool(false);
            if (this.xOffset !== null) { w.bool(true); w.varInt(this.xOffset); } else w.bool(false);
            if (this.yOffset !== null) { w.bool(true); w.varInt(this.yOffset); } else w.bool(false);

            if (this.pixels !== null) {
                w.bool(true);
                w.varUInt(this.pixels.length);
                for (const px of this.pixels) w.i32le(px);
            } else w.bool(false);
            return;
        }

        let flags = 0;
        if (this.mapsIncludedIn !== null) flags |= 0x08;
        if (this.trackedObjects !== null || this.decorations !== null) flags |= 0x04;
        if (this.pixels !== null) flags |= 0x02;

        w.varUInt(flags);
        w.u8(this.dimension);
        w.bool(this.locked);
        w.varInt(this.origin[0]);
        w.varInt(this.origin[1]);
        w.varInt(this.origin[2]);

        if ((flags & 0x08) !== 0) {
            const list = this.mapsIncludedIn ?? [];
            w.varUInt(list.length);
            for (const id of list) w.varInt64(id);
        }
        if ((flags & (0x08 | 0x04 | 0x02)) !== 0) {
            w.u8(this.scale ?? 0);
        }
        if ((flags & 0x04) !== 0) {
            const objs = this.trackedObjects ?? [];
            w.varUInt(objs.length);
            for (const obj of objs) {
                w.i32le(obj.type);
                if (obj.type === 0) {
                    w.varInt64(obj.entityId ?? 0n);
                } else {
                    const pos = obj.blockPos ?? [0, 0, 0];
                    w.varInt(pos[0]);
                    w.varInt(pos[1]);
                    w.varInt(pos[2]);
                }
            }
            const decs = this.decorations ?? [];
            w.varUInt(decs.length);
            for (const d of decs) {
                w.u8(d.type);
                w.u8(d.rotation);
                w.u8(d.x);
                w.u8(d.y);
                w.string(d.label);
                w.varUInt(argbLeToVarRgba(d.color));
            }
        }
        if ((flags & 0x02) !== 0) {
            w.varInt(this.width ?? 0);
            w.varInt(this.height ?? 0);
            w.varInt(this.xOffset ?? 0);
            w.varInt(this.yOffset ?? 0);
            const px = this.pixels ?? [];
            w.varUInt(px.length);
            for (const c of px) w.varUInt(argbLeToVarRgba(c));
        }
    }
}

registerPacket(PacketIds.ClientBoundMapItemData, ClientBoundMapItemDataPacket);
