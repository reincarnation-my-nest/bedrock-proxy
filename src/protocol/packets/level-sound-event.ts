import type { BinaryReader, BinaryWriter } from '../binary.js';
import type { Packet } from './packet.js';
import { PacketIds } from './ids.js';
import { registerPacket } from './registry.js';
import { ProtocolVersions } from '../versions.js';

// test dump, @ todo: реализовать дампер нормальный по всем звукам
const SOUND_NAME_TO_ID: Record<string, number> = {
    'item.use.on': 0,
    'hit': 1,
    'step': 2,
    'fly': 3,
    'jump': 4,
    'break': 5,
    'place': 6,
    'heavy.step': 7,
    'gallop': 8,
    'fall': 9,
    'ambient': 10,
    'ambient.baby': 11,
    'ambient.in.water': 12,
    'breathe': 13,
    'death': 14,
    'death.in.water': 15,
    'death.to.zombie': 16,
    'hurt': 17,
    'hurt.in.water': 18,
    'mad': 19,
    'boost': 20,
    'bow': 21,
    'squish.big': 22,
    'squish.small': 23,
    'fall.big': 24,
    'fall.small': 25,
    'splash': 26,
    'fizz': 27,
    'flap': 28,
    'swim': 29,
    'drink': 30,
    'eat': 31,
    'takeoff': 32,
    'shake': 33,
    'plop': 34,
    'land': 35,
    'saddle': 36,
    'armor': 37,
    'armor.place': 38,
    'add.chest': 39,
    'throw': 40,
    'attack': 41,
    'attack.nodamage': 42,
    'attack.strong': 43,
    'warn': 44,
    'shear': 45,
    'milk': 46,
    'thunder': 47,
    'explode': 48,
    'fire': 49,
    'ignite': 50,
    'fuse': 51,
    'stare': 52,
    'spawn': 53,
    'shoot': 54,
    'break.block': 55,
    'launch': 56,
    'blast': 57,
    'large.blast': 58,
    'twinkle': 59,
    'remedy': 60,
    'unfect': 61,
    'levelup': 62,
    'bow.hit': 63,
    'bullet.hit': 64,
    'extinguish.fire': 65,
    'item.fizz': 66,
    'chest.open': 67,
    'chest.closed': 68,
    'shulkerbox.open': 69,
    'shulkerbox.closed': 70,
    'enderchest.open': 71,
    'enderchest.closed': 72,
    'power.on': 73,
    'power.off': 74,
    'attach': 75,
    'detach': 76,
    'deny': 77,
    'tripod': 78,
    'pop': 79,
    'drop.slot': 80,
    'note': 81,
    'thorns': 82,
    'piston.in': 83,
    'piston.out': 84,
    'portal': 85,
    'water': 86,
    'lava.pop': 87,
    'lava': 88,
    'burp': 89,
    'bucket.fill.water': 90,
    'bucket.fill.lava': 91,
    'bucket.empty.water': 92,
    'bucket.empty.lava': 93,
    'equip.chain': 94,
    'equip.diamond': 95,
    'equip.generic': 96,
    'equip.gold': 97,
    'equip.iron': 98,
    'equip.leather': 99,
    'equip.elytra': 100,
    'record.13': 101,
    'record.cat': 102,
    'record.blocks': 103,
    'record.chirp': 104,
    'record.far': 105,
    'record.mall': 106,
    'record.mellohi': 107,
    'record.stal': 108,
    'record.strad': 109,
    'record.ward': 110,
    'record.11': 111,
    'record.wait': 112,
    'record.null': 113,
    'flop': 114,
    'guardian.curse': 115,
    'mob.warning': 116,
    'mob.warning.baby': 117,
    'teleport': 118,
    'shulker.open': 119,
    'shulker.close': 120,
    'haggle': 121,
    'haggle.yes': 122,
    'haggle.no': 123,
    'haggle.idle': 124,
    'chorusgrow': 125,
    'chorusdeath': 126,
    'glass': 127,
    'potion.brewed': 128,
    'cast.spell': 129,
    'prepare.attack.spell': 130,
    'prepare.summon': 131,
    'prepare.wololo': 132,
    'fang': 133,
    'charge': 134,
    'camera.take_picture': 135,
    'leashknot.place': 136,
    'leashknot.break': 137,
    'growl': 138,
    'whine': 139,
    'pant': 140,
    'purr': 141,
    'purreow': 142,
    'death.min.volume': 143,
    'death.mid.volume': 144,
    'imitate.blaze': 145,
    'imitate.cave_spider': 146,
    'imitate.creeper': 147,
    'imitate.elder_guardian': 148,
    'imitate.ender_dragon': 149,
    'imitate.enderman': 150,
    'imitate.endermite': 151,
    'imitate.evocation_illager': 152,
    'imitate.ghast': 153,
    'imitate.husk': 154,
    'imitate.magma_cube': 156,
    'imitate.polar_bear': 157,
    'imitate.shulker': 158,
    'imitate.silverfish': 159,
    'imitate.skeleton': 160,
    'imitate.slime': 161,
    'imitate.spider': 162,
    'imitate.stray': 163,
    'imitate.vex': 164,
    'imitate.vindication_illager': 165,
    'imitate.witch': 166,
    'imitate.wither': 167,
    'imitate.wither_skeleton': 168,
    'imitate.wolf': 169,
    'imitate.zombie': 170,
    'imitate.zombie_pigman': 171,
    'imitate.zombie_villager': 172,
    'block.end_portal_frame.fill': 173,
    'block.end_portal.spawn': 174,
    'anvil.use': 175,
    'bottle.dragonbreath': 176,
    'portal.travel': 177,
    'trident.hit': 178,
    'trident.return': 179,
    'trident.riptide_1': 180,
    'trident.riptide_2': 181,
    'trident.riptide_3': 182,
    'trident.throw': 183,
    'trident.thunder': 184,
    'trident.hit_ground': 185,
    'default': 186,
};

const ID_TO_SOUND_NAME: Record<number, string> = Object.fromEntries(
    Object.entries(SOUND_NAME_TO_ID).map(([k, v]) => [v, k]),
);

export class LevelSoundEventPacket implements Packet {
    readonly pid = PacketIds.LevelSoundEvent;
    soundName = 'default';
    soundId = 186;
    posX = 0;
    posY = 0;
    posZ = 0;
    extraData = 0;
    entityType = '';
    isBabyMob = false;
    isGlobal = false;
    entityUniqueId = -1n;
    fireAtPosition: [number, number, number] | null = null;

    read(r: BinaryReader, protocol: number): void {
        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            this.soundName = r.string();
            this.soundId = SOUND_NAME_TO_ID[this.soundName] ?? 186;
        } else {
            this.soundId = r.varUInt();
            this.soundName = ID_TO_SOUND_NAME[this.soundId] ?? 'default';
        }

        this.posX = r.f32le();
        this.posY = r.f32le();
        this.posZ = r.f32le();
        this.extraData = r.varInt();
        this.entityType = r.string();
        this.isBabyMob = r.bool();
        this.isGlobal = r.bool();
        this.entityUniqueId = r.i64le();

        if (protocol > ProtocolVersions.Protocol1_26_10) {
            this.fireAtPosition = r.bool() ? [r.f32le(), r.f32le(), r.f32le()] : null;
        } else {
            this.fireAtPosition = null;
        }
    }

    write(w: BinaryWriter, protocol: number): void {
        if (protocol >= ProtocolVersions.Protocol1_26_30) {
            w.string(this.soundName);
        } else {
            let outSoundId = this.soundId;
            if (protocol <= ProtocolVersions.Protocol1_26_10 && outSoundId >= 600) {
                outSoundId = 599;
            } else if (protocol <= ProtocolVersions.Protocol1_26_20 && outSoundId >= 602) {
                outSoundId = 601;
            }
            w.varUInt(outSoundId);
        }

        w.f32le(this.posX);
        w.f32le(this.posY);
        w.f32le(this.posZ);
        w.varInt(this.extraData);
        w.string(this.entityType);
        w.bool(this.isBabyMob);
        w.bool(this.isGlobal);
        w.i64le(this.entityUniqueId);

        if (protocol > ProtocolVersions.Protocol1_26_10) {
            if (this.fireAtPosition !== null) {
                w.bool(true);
                w.f32le(this.fireAtPosition[0]);
                w.f32le(this.fireAtPosition[1]);
                w.f32le(this.fireAtPosition[2]);
            } else {
                w.bool(false);
            }
        }
    }
}

registerPacket(PacketIds.LevelSoundEvent, LevelSoundEventPacket);
