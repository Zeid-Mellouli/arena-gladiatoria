// Which enemy clip to show and at what time, from the simulation (it stays authoritative).
import { CFG } from '../../shared/sim/data';
import { BOSS_WEAPONS, MURMILLO_WEAPON, RETIARIUS_WEAPON } from '../../shared/sim/weapons';
import type { Enemy } from '../../shared/sim/state';

export type FoeClip = 'idle' | 'run' | 'attack' | 'open' | 'slam' | 'net' | 'roar';

/** Time marks of the authored clips (s), see art/blender/_foe.py. */
export const FOE_CLIP = { activeStart: 0.3, activeEnd: 14 / 30, end: 1, open: 0.2 } as const;

export interface FoePose { clip: FoeClip; time: number }

const ratio = (v: number, max: number): number => Math.min(1, Math.max(0, v / max));
const { activeStart: A, activeEnd: B, end: END } = FOE_CLIP;

/** Writes the pose into `out` (no allocation). `runTime` is the run clip's own clock. */
export function foeClip(
  e: Pick<Enemy, 'kind' | 'action' | 't' | 'attack'>, time: number, runTime: number, moving: boolean, out: FoePose,
): FoePose {
  const boss = e.kind === 'boss';
  const swing: FoeClip = boss && (e.attack === 'net' || e.attack === 'slam') ? e.attack : 'attack';
  const stats = (e.kind === 'murmillo' ? MURMILLO_WEAPON : RETIARIUS_WEAPON).hits[0];
  const bossAttack = e.attack === '' ? 'thrust' : e.attack;
  out.clip = 'idle';
  out.time = 0;
  switch (e.action) {
    case 'windup':
      out.clip = swing;
      out.time = A * ratio(e.t, boss ? BOSS_WEAPONS[bossAttack].hits[0].windup : stats.windup);
      break;
    case 'attack':
      out.clip = swing;
      out.time = A + (B - A) * ratio(e.t, boss ? BOSS_WEAPONS.thrust.hits[0].active : stats.active);
      break;
    case 'recovery':
      if (e.kind === 'murmillo') { // the shield drops: this is the opening
        out.clip = 'open';
        out.time = Math.min(FOE_CLIP.open, e.t);
      } else {
        out.clip = swing;
        const total = boss ? BOSS_WEAPONS[bossAttack].hits[0].recovery : stats.recovery;
        // The boss's net and slam strike at once: their active frames open the recovery.
        const strike = swing === 'attack' ? 0 : B - A;
        out.time = e.t < strike ? A + e.t : B + (END - B) * ratio(e.t - strike, total - strike);
      }
      break;
    case 'roar':
      out.clip = 'roar';
      out.time = ratio(e.t, CFG.boss.roarDuration) * END;
      break;
    case 'stunned':
      if (e.kind === 'murmillo') { out.clip = 'open'; out.time = FOE_CLIP.open; }
      break;
    case 'dead':
      break;
    default:
      out.clip = moving ? 'run' : 'idle';
      out.time = moving ? runTime : time;
  }
  return out;
}
