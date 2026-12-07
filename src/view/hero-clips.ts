// Which gladiator clip to show and at what time, from the simulation (it stays authoritative).
import { CLASSES, DEFAULT_CLASS } from '../../shared/sim/weapons';
import type { Player } from '../../shared/sim/state';

export type HeroClip = 'idle' | 'run' | 'attack' | 'block' | 'roll';

/** Time marks of the authored clips (s), see art/blender/gladiator.py. */
export const CLIP = { idle: 2, run: 0.6, attack: 1, block: 0.2, roll: 0.5, activeStart: 0.3, activeEnd: 14 / 30, runSpeed: 5 } as const;

export interface ClipPose { clip: HeroClip; time: number }

const ratio = (v: number, max: number): number => Math.min(1, Math.max(0, v / max));

/**
 * Writes the pose into `out` (no allocation). `time` is the world clock (idle loop) and `runTime`
 * the run clip's own clock (distance run / 5 m/s).
 */
export function heroClip(p: Pick<Player, 'action' | 't' | 'combo'> & Partial<Pick<Player, 'cls'>>, time: number, runTime: number, out: ClipPose): ClipPose {
  const def = CLASSES[p.cls ?? DEFAULT_CLASS];
  switch (p.action) {
    case 'attack': {
      const hit = def.weapon.hits[Math.max(0, p.combo - 1)];
      out.clip = 'attack';
      if (p.t < hit.windup) out.time = CLIP.activeStart * ratio(p.t, hit.windup);
      else if (p.t < hit.windup + hit.active) {
        out.time = CLIP.activeStart + (CLIP.activeEnd - CLIP.activeStart) * ratio(p.t - hit.windup, hit.active);
      } else out.time = CLIP.activeEnd + (CLIP.attack - CLIP.activeEnd) * ratio(p.t - hit.windup - hit.active, hit.recovery);
      break;
    }
    case 'special':
      out.clip = 'attack';
      out.time = CLIP.activeEnd;
      break;
    case 'roll':
      out.clip = 'roll';
      out.time = CLIP.roll * ratio(p.t, def.roll.duration + def.roll.recovery);
      break;
    case 'block':
      out.clip = 'block';
      out.time = Math.min(CLIP.block, p.t);
      break;
    case 'move':
      out.clip = 'run';
      out.time = runTime % CLIP.run;
      break;
    case 'idle':
      out.clip = 'idle';
      out.time = time % CLIP.idle;
      break;
    default: // stunned, netted, dead: a frozen stance, the body tilt tells them apart
      out.clip = 'idle';
      out.time = 0;
  }
  return out;
}
