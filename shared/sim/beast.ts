// A beast let loose by the crowd: it comes in through a gate, goes for the nearest living gladiator
// and shows a red ring on the ground before each blow. Pure and deterministic.
import { ARENA, CFG } from './data';
import { angleDiff, collideArena, headingTo, turnToward, type Body } from './geometry';
import type { BeastKind } from './vote';

export type BeastAction = 'enter' | 'idle' | 'walk' | 'windup' | 'attack' | 'recovery' | 'dead';

export interface Beast {
  kind: BeastKind;
  /** Gate of arena.json it came through. */
  gate: number;
  x: number; z: number; heading: number;
  hp: number; hpMax: number;
  action: BeastAction;
  t: number;
  flash: number;
  /** The ring of the coming blow, fixed when the wind-up starts. */
  ringX: number; ringZ: number;
  /** Gladiators (bit per slot) already touched by the current blow. */
  struck: number;
}

/** What the beast needs of a gladiator. */
export interface Prey { slot: number; alive: boolean; p: Body }

export const beastStats = (kind: BeastKind) => CFG.beasts.kinds[kind];
export const beastAlive = (b: Beast | null): b is Beast => b !== null && b.action !== 'dead';
/** Seconds of warning before the blow lands, never below the game's minimum. */
export const beastWindup = (kind: BeastKind): number => Math.max(CFG.telegraph.minWindup, beastStats(kind).windup);

export function newBeast(kind: BeastKind, gate: number): Beast {
  const g = ARENA.gates[gate], from = g.spawnSlots[0], hp = beastStats(kind).hp;
  return {
    kind, gate, x: from.x, z: from.z, heading: headingTo(from.x, from.z, g.entry.x, g.entry.z),
    hp, hpMax: hp, action: 'enter', t: 0, flash: 0, ringX: 0, ringZ: 0, struck: 0,
  };
}

/** Returns true if it died of this. Untouchable while it comes in. */
export function damageBeast(b: Beast, amount: number): boolean {
  if (b.action === 'dead' || b.action === 'enter') return false;
  b.hp = Math.max(0, b.hp - amount);
  b.flash = CFG.beasts.flash;
  if (b.hp > 0) return false;
  b.action = 'dead';
  b.t = 0;
  return true;
}

/** Keeps a gladiator's circle out of the beast's. */
export function pushFromBeast(p: Body, x: number, z: number, kind: BeastKind): void {
  const min = beastStats(kind).radius + CFG.player.radius;
  const dx = p.x - x, dz = p.z - z;
  const d = Math.hypot(dx, dz);
  if (d >= min) return;
  if (d < 1e-6) p.x = x + min;
  else { p.x = x + (dx / d) * min; p.z = z + (dz / d) * min; }
}

/** The heading to walk to (tx, tz), bent around a column standing in the way. */
function around(b: Beast, tx: number, tz: number, radius: number): number {
  let h = headingTo(b.x, b.z, tx, tz);
  const reach = Math.hypot(tx - b.x, tz - b.z);
  for (const col of ARENA.columns) {
    const d = Math.hypot(col.x - b.x, col.z - b.z);
    const clear = col.radius + radius + CFG.beasts.columnMargin;
    if (d > reach || d > clear + CFG.beasts.columnLook) continue;
    const to = headingTo(b.x, b.z, col.x, col.z);
    const off = angleDiff(to, h);
    const half = Math.asin(Math.min(1, clear / Math.max(d, 1e-6)));
    if (Math.abs(off) < half) h = to + (off >= 0 ? half : -half);
  }
  return h;
}

function nearest(b: Beast, prey: readonly Prey[]): Prey | null {
  let best: Prey | null = null, dist = Infinity;
  for (const v of prey) {
    if (!v.alive) continue;
    const d = Math.hypot(v.p.x - b.x, v.p.z - b.z);
    if (d < dist) { dist = d; best = v; }
  }
  return best;
}

export interface BeastHooks {
  /** The red ring appears. */
  windup(x: number, z: number): void;
  /** The blow lands on this one, coming from the beast. */
  strike(v: Prey): void;
}

export function stepBeast(b: Beast, prey: readonly Prey[], hooks: BeastHooks, dt: number): void {
  const def = beastStats(b.kind);
  b.t += dt;
  b.flash = Math.max(0, b.flash - dt);
  if (b.action === 'dead') return;

  if (b.action === 'enter') {
    const entry = ARENA.gates[b.gate].entry;
    const d = Math.hypot(entry.x - b.x, entry.z - b.z);
    const step = CFG.beasts.enterSpeed * dt;
    if (d <= step) { b.x = entry.x; b.z = entry.z; b.action = 'idle'; b.t = 0; collideArena(b, def.radius); }
    else { b.x += ((entry.x - b.x) / d) * step; b.z += ((entry.z - b.z) / d) * step; }
    return;
  }

  if (b.action === 'windup') {
    if (b.t < beastWindup(b.kind)) return;
    b.action = 'attack';
    b.t = 0;
  }
  if (b.action === 'attack') {
    for (const v of prey) {
      const bit = 1 << v.slot;
      if (!v.alive || b.struck & bit || Math.hypot(v.p.x - b.ringX, v.p.z - b.ringZ) > def.strikeRadius + CFG.player.radius) continue;
      b.struck |= bit;
      hooks.strike(v);
    }
    if (b.t >= def.active) { b.action = 'recovery'; b.t = 0; }
    return;
  }
  if (b.action === 'recovery') {
    if (b.t >= def.recovery) { b.action = 'idle'; b.t = 0; }
    return;
  }

  const target = nearest(b, prey);
  if (!target) { b.action = 'idle'; return; }
  const dist = Math.hypot(target.p.x - b.x, target.p.z - b.z);
  const face = headingTo(b.x, b.z, target.p.x, target.p.z);
  const close = dist <= def.attackRange;
  const want = close ? face : around(b, target.p.x, target.p.z, def.radius);
  b.heading = turnToward(b.heading, want, (def.turnRateDeg * Math.PI / 180) * dt);

  if (close) {
    if (Math.abs(angleDiff(b.heading, face)) <= (CFG.beasts.aimDeg * Math.PI) / 180) {
      b.action = 'windup';
      b.t = 0;
      b.struck = 0;
      b.ringX = b.x + Math.sin(b.heading) * def.strikeOffset;
      b.ringZ = b.z + Math.cos(b.heading) * def.strikeOffset;
      hooks.windup(b.ringX, b.ringZ);
    } else b.action = 'idle';
    return;
  }
  b.action = 'walk';
  // It turns before it runs.
  const ahead = Math.max(0, Math.cos(angleDiff(b.heading, want)));
  b.x += Math.sin(b.heading) * def.speed * ahead * dt;
  b.z += Math.cos(b.heading) * def.speed * ahead * dt;
  collideArena(b, def.radius);
}
