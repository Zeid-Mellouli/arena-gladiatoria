// One description for every weapon, the gladiators' and the enemies' (numbers in data/config.json).
import { CFG } from './data';

export interface Strike {
  damage: number; windup: number; active: number; recovery: number;
  knockback: number;                 // metres
  stamina?: number;                  // paid by the gladiator when the strike starts
  stun?: number;                     // seconds, interrupts even a murmillo
  pierceShield?: boolean;            // goes through a raised shield
}

/** arc: sector in front; thrust: band in front; disc / ring: area (the Champion's net and wrath). */
export interface Weapon {
  shape: 'arc' | 'thrust' | 'disc' | 'ring';
  range: number;
  arcDeg?: number; width?: number; inner?: number;
  hits: Strike[];
}

/** burst: all around; dash: lunge through a band; throw: area thrown at the aim point. */
export interface Special {
  type: 'burst' | 'dash' | 'throw';
  cooldown: number; damage: number; duration: number; knockback: number; stun: number;
  root?: number;                     // seconds the targets cannot move
  radius?: number;                   // burst, throw
  distance?: number;                 // dash: distance run; throw: longest throw
  width?: number;                    // dash
  hitAt: number[];                   // fractions of the duration (burst, throw)
  invulnerable: boolean;
  spin: number;                      // turns shown during the move
}

export interface ClassDef {
  model: string;                     // file in assets/models (missing: the sword's)
  ring: string;                      // ground ring colour
  moveSpeed: number;
  weapon: Weapon;
  attack: { buffer: number; comboWindow: number; moveFactor: number };
  block: {
    arcDeg: number; moveFactor: number; staminaPerDamage: number; guardBreakStun: number;
    perfectWindow: number; perfectStagger: number; perfectRearm: number;
  };
  roll: { cost: number; duration: number; distance: number; iframeStart: number; iframeEnd: number; recovery: number };
  special: Special;
}

export type ClassId = keyof typeof CFG.classes;
export const CLASSES = CFG.classes as unknown as Record<ClassId, ClassDef>;
export const CLASS_IDS = Object.keys(CFG.classes) as ClassId[];
export const DEFAULT_CLASS: ClassId = 'sword';
export const isClassId = (id: string): id is ClassId => (CLASS_IDS as string[]).includes(id);

export const RETIARIUS_WEAPON = CFG.enemies.retiarius.weapon as Weapon;
export const MURMILLO_WEAPON = CFG.enemies.murmillo.weapon as Weapon;
export const BOSS_WEAPONS = CFG.boss.weapons as Record<'thrust' | 'net' | 'slam', Weapon>;
