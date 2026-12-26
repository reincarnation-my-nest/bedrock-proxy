import type { BinaryReader, BinaryWriter } from '../binary.js';
import { ProtocolVersions } from '../versions.js';

export interface SkinAnimation {
    imageWidth: number;
    imageHeight: number;
    imageData: Buffer;
    animationType: number;
    frameCount: number;
    expressionType: number;
}

export interface PersonaPiece {
    pieceId: string;
    pieceTypeId: number;
    pieceTypeName: string;
    packIdUuid: Buffer;
    packIdStr: string;
    isDefault: boolean;
    productId: string;
}

export interface PersonaPieceTint {
    pieceType: string;
    colours: [number, number, number, number];
}

export interface SerializedSkin {
    skinId: string;
    playFabId: string;
    resourcePatch: string;
    skinImageWidth: number;
    skinImageHeight: number;
    skinData: Buffer;
    animations: SkinAnimation[];
    capeImageWidth: number;
    capeImageHeight: number;
    capeData: Buffer;
    geometryData: string;
    geometryDataEngineVersion: string;
    animationData: string;
    capeId: string;
    fullId: string;
    armSize: string; // 'slim' | 'wide'
    skinColourArgb: number;
    personaPieces: PersonaPiece[];
    pieceTintColours: PersonaPieceTint[];
    personaSkin: boolean;
    premiumSkin: boolean;
    personaCapeOnClassicSkin: boolean;
    primaryUser: boolean;
    overrideAppearance: boolean;
    trusted: boolean;
    profileHash: string;
}

const PIECE_TYPES = [
    'unknown', 'persona_skeleton', 'persona_body', 'persona_skin', 'persona_bottom',
    'persona_feet', 'persona_dress', 'persona_top', 'persona_high_pants', 'persona_hands',
    'persona_outerwear', 'persona_facial_hair', 'persona_mouth', 'persona_eyes', 'persona_hair',
    'persona_hood', 'persona_back', 'persona_face_accessory', 'persona_head', 'persona_legs',
    'persona_left_leg', 'persona_right_leg', 'persona_arms', 'persona_left_arm', 'persona_right_arm',
    'persona_capes', 'persona_classic_skin', 'persona_emote', 'unsupported',
];

function pieceNameToId(name: string): number {
    const idx = PIECE_TYPES.indexOf(name);
    return idx >= 0 ? idx : 0;
}

function pieceIdToName(id: number): string {
    return PIECE_TYPES[id] ?? 'unknown';
}

function uuidStrToBedrockBytes(uuidStr: string): Buffer {
    const hex = uuidStr.replace(/-/g, '');
    if (hex.length !== 32) return Buffer.alloc(16);
    const raw = Buffer.from(hex, 'hex');
    const out = Buffer.alloc(16);
    for (let i = 0; i < 8; i++) out[i] = raw[7 - i];
    for (let i = 0; i < 8; i++) out[8 + i] = raw[15 - i];
    return out;
}

function bedrockBytesToUuidStr(buf: Buffer): string {
    if (buf.length !== 16) return '00000000-0000-0000-0000-000000000000';
    const raw = Buffer.alloc(16);
    for (let i = 0; i < 8; i++) raw[i] = buf[7 - i];
    for (let i = 0; i < 8; i++) raw[8 + i] = buf[15 - i];
    const h = raw.toString('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function parseHexArgb(hex: string): number {
    const clean = hex.replace(/^#/, '');
    if (!clean || clean === '0') return 0;
    const val = parseInt(clean, 16) >>> 0;
    return clean.length <= 6 ? ((0xff000000 | val) | 0) : (val | 0);
}

function formatHexArgb(argb: number): string {
    if (argb === 0) return '#0';
    return '#' + (argb >>> 0).toString(16).padStart(8, '0');
}

function tintToWireType(pieceType: string): string {
    if (pieceType === 'persona_hand') return 'hands';
    return pieceType.replace(/^persona_/, '');
}

function tintFromWireType(wireType: string): string {
    if (wireType === 'hands') return 'persona_hand';
    if (wireType === 'unsupported') return wireType;
    return wireType.startsWith('persona_') ? wireType : `persona_${wireType}`;
}

export function readSkin(r: BinaryReader, protocol: number): SerializedSkin {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;

    const skinId = r.string();
    const playFabId = isV2225 ? '' : r.string();
    const resourcePatch = r.string();
    const skinImageWidth = r.u32le();
    const skinImageHeight = r.u32le();
    const skinLen = r.varUInt();
    const skinData = skinLen > 0 ? r.bytes(skinLen) : Buffer.alloc(0);

    const animCount = isV2168 ? r.varUInt() : r.u32le();
    const animations: SkinAnimation[] = [];
    for (let i = 0; i < animCount; i++) {
        const imageWidth = r.u32le();
        const imageHeight = r.u32le();
        const imgLen = r.varUInt();
        const imageData = imgLen > 0 ? r.bytes(imgLen) : Buffer.alloc(0);
        const animationType = isV2168 ? r.varUInt() : r.u32le();
        const frameCount = r.f32le();
        const expressionType = isV2168 ? r.varUInt() : r.u32le();
        animations.push({ imageWidth, imageHeight, imageData, animationType, frameCount, expressionType });
    }

    const capeImageWidth = r.u32le();
    const capeImageHeight = r.u32le();
    const capeLen = r.varUInt();
    const capeData = capeLen > 0 ? r.bytes(capeLen) : Buffer.alloc(0);
    const geometryData = r.string();
    const geometryDataEngineVersion = r.string();
    const animationData = r.string();
    const capeId = r.string();
    const fullId = r.string();

    let armSize: string;
    let skinColourArgb: number;
    if (isV2168) {
        armSize = r.u8() === 0 ? 'slim' : 'wide';
        skinColourArgb = r.i32le();
    } else {
        armSize = r.string();
        skinColourArgb = parseHexArgb(r.string());
    }

    const pieceCount = isV2168 ? r.varUInt() : r.u32le();
    const personaPieces: PersonaPiece[] = [];
    for (let i = 0; i < pieceCount; i++) {
        const pieceId = r.string();
        let pieceTypeId: number;
        let pieceTypeName: string;
        let packIdUuid: Buffer;
        let packIdStr: string;

        if (isV2168) {
            pieceTypeId = r.u32le();
            pieceTypeName = pieceIdToName(pieceTypeId);
            packIdUuid = r.bytes(16);
            packIdStr = bedrockBytesToUuidStr(packIdUuid);
        } else {
            pieceTypeName = r.string();
            pieceTypeId = pieceNameToId(pieceTypeName);
            packIdStr = r.string();
            packIdUuid = uuidStrToBedrockBytes(packIdStr);
        }

        const isDefault = r.bool();
        const productId = r.string();
        personaPieces.push({ pieceId, pieceTypeId, pieceTypeName, packIdUuid, packIdStr, isDefault, productId });
    }

    const tintCount = isV2168 ? r.varUInt() : r.u32le();
    const pieceTintColours: PersonaPieceTint[] = [];
    for (let i = 0; i < tintCount; i++) {
        if (isV2168) {
            const pieceType = tintFromWireType(r.string());
            const colours: [number, number, number, number] = [r.i32le(), r.i32le(), r.i32le(), r.i32le()]; // было i32be()
            pieceTintColours.push({ pieceType, colours });
        } else {
            const pieceType = r.string();
            const cCount = r.u32le();
            const rawCols: number[] = [];
            for (let j = 0; j < cCount; j++) rawCols.push(parseHexArgb(r.string()));
            pieceTintColours.push({
                pieceType,
                colours: [rawCols[0] ?? 0, rawCols[1] ?? 0, rawCols[2] ?? 0, rawCols[3] ?? 0],
            });
        }
    }

    const personaSkin = r.bool();
    const premiumSkin = r.bool();
    const personaCapeOnClassicSkin = r.bool();
    const primaryUser = r.bool();
    const overrideAppearance = r.bool();

    let trusted = false;
    let profileHash = '';
    if (isV2168) {
        trusted = r.string().toLowerCase() === 'true';
        profileHash = r.string();
    }

    return {
        skinId,
        playFabId,
        resourcePatch,
        skinImageWidth,
        skinImageHeight,
        skinData,
        animations,
        capeImageWidth,
        capeImageHeight,
        capeData,
        geometryData,
        geometryDataEngineVersion,
        animationData,
        capeId,
        fullId,
        armSize,
        skinColourArgb,
        personaPieces,
        pieceTintColours,
        personaSkin,
        premiumSkin,
        personaCapeOnClassicSkin,
        primaryUser,
        overrideAppearance,
        trusted,
        profileHash,
    };
}

export function writeSkin(w: BinaryWriter, s: SerializedSkin, protocol: number): void {
    const isV2168 = protocol >= ProtocolVersions.Protocol1_26_40;
    const isV2225 = protocol >= ProtocolVersions.Protocol1_26_60;

    w.string(s.skinId);
    if (!isV2225) {
        w.string(s.playFabId);
    }
    w.string(s.resourcePatch);
    w.u32le(s.skinImageWidth);
    w.u32le(s.skinImageHeight);
    w.varUInt(s.skinData.length);
    if (s.skinData.length > 0) w.bytes(s.skinData);

    if (isV2168) w.varUInt(s.animations.length);
    else w.u32le(s.animations.length);

    for (const anim of s.animations) {
        w.u32le(anim.imageWidth);
        w.u32le(anim.imageHeight);
        w.varUInt(anim.imageData.length);
        if (anim.imageData.length > 0) w.bytes(anim.imageData);
        if (isV2168) w.varUInt(anim.animationType);
        else w.u32le(anim.animationType);
        w.f32le(anim.frameCount);
        if (isV2168) w.varUInt(anim.expressionType);
        else w.u32le(anim.expressionType);
    }

    w.u32le(s.capeImageWidth);
    w.u32le(s.capeImageHeight);
    w.varUInt(s.capeData.length);
    if (s.capeData.length > 0) w.bytes(s.capeData);
    w.string(s.geometryData);
    w.string(s.geometryDataEngineVersion);
    w.string(s.animationData);
    w.string(s.capeId);
    w.string(s.fullId);

    if (isV2168) {
        w.u8(s.armSize === 'slim' ? 0 : 1);
        w.i32le(s.skinColourArgb);
    } else {
        w.string(s.armSize || 'wide');
        w.string(formatHexArgb(s.skinColourArgb));
    }

    if (isV2168) w.varUInt(s.personaPieces.length);
    else w.u32le(s.personaPieces.length);

    for (const p of s.personaPieces) {
        w.string(p.pieceId);
        if (isV2168) {
            w.u32le(p.pieceTypeId);
            w.bytes(p.packIdUuid);
        } else {
            w.string(p.pieceTypeName);
            w.string(p.packIdStr);
        }
        w.bool(p.isDefault);
        w.string(p.productId);
    }

    if (isV2168) w.varUInt(s.pieceTintColours.length);
    else w.u32le(s.pieceTintColours.length);

    for (const t of s.pieceTintColours) {
        if (isV2168) {
            w.string(tintToWireType(t.pieceType));
            w.i32le(t.colours[0]);
            w.i32le(t.colours[1]);
            w.i32le(t.colours[2]);
            w.i32le(t.colours[3]);
        } else {
            w.string(t.pieceType);
            w.u32le(4);
            for (const c of t.colours) {
                w.string(formatHexArgb(c));
            }
        }
    }

    w.bool(s.personaSkin);
    w.bool(s.premiumSkin);
    w.bool(s.personaCapeOnClassicSkin);
    w.bool(s.primaryUser);
    w.bool(s.overrideAppearance);

    if (isV2168) {
        w.string(s.trusted ? 'true' : 'false');
        w.string(s.profileHash);
    }
}
