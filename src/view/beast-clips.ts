// Which clip of a beast's file shows the server's state, and where in it. Pure: no Three.js.
// The attack clip is authored in real server seconds: wind-up, active, recovery in a row.
import { beastStats, beastWindup } from '../../shared/sim/beast';
import type { BeastView as BeastState } from '../../shared/net/protocol';

export type BeastClip = 'idle' | 'walk' | 'attack' | 'hurt' | 'death';
export const BEAST_CLIPS: readonly BeastClip[] = ['idle', 'walk', 'attack', 'hurt', 'death'];

export interface BeastPose { clip: BeastClip; time: number }

/**
 * `age`: seconds since the state was received. `walk`: share of the walk cycle covered by the ground
 * distance. `hurt`: seconds since the last blow, negative if none is being shown. Writes into `out`.
 */
export function beastClip(s: BeastState, age: number, walk: number, clock: number, hurt: number, durations: Readonly<Record<BeastClip, number>>, out: BeastPose): BeastPose {
  const def = beastStats(s.kind);
  const t = s.t + age;
  switch (s.action) {
    case 'windup': out.clip = 'attack'; out.time = Math.min(t, beastWindup(s.kind)); break;
    case 'attack': out.clip = 'attack'; out.time = beastWindup(s.kind) + Math.min(t, def.active); break;
    case 'recovery': out.clip = 'attack'; out.time = beastWindup(s.kind) + def.active + Math.min(t, def.recovery); break;
    case 'dead': out.clip = 'death'; out.time = t; break;
    default:
      // A flinch never hides a blow (above): it only replaces standing and walking.
      if (hurt >= 0 && hurt < durations.hurt) { out.clip = 'hurt'; out.time = hurt; }
      else if (s.action === 'idle') { out.clip = 'idle'; out.time = clock % durations.idle; }
      else { out.clip = 'walk'; out.time = walk * durations.walk; }
  }
  // Never the very end: a clip action would wrap to its first frame, and death holds its last one.
  out.time = Math.max(0, Math.min(out.time, durations[out.clip] - 1e-4));
  return out;
}
