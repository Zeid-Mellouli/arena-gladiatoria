// Free-for-all arena: up to 5 gladiators, last one standing. Pure and deterministic: the same seed
// and the same intents per step give the same match.
import { ARENA, CFG } from './data';
import { collideArena, headingTo, inArc, inBand } from './geometry';
import { stepGladiator, type GladiatorEnv } from './gladiator';
import { deriveSeed, newStream, rngFloat, rngInt, type RngStream } from './rng';
import { beastAlive, beastStats, damageBeast, newBeast, pushFromBeast, stepBeast, type Beast, type BeastHooks } from './beast';
import { cheered, closeBallot, cooled, newBallot, openBallot, type Ballot, type BeastKind, type VoteRules } from './vote';
import { newIntent, newPlayer, type FxQueue, type FxType, type Intent, type Player, type Stats } from './state';
import { CLASSES, type ClassId, type Special, type Strike } from './weapons';

const O = CFG.online;

export interface Gladiator {
  slot: number;
  p: Player;
  alive: boolean;
  outTick: number;
  kills: number;
  dealt: number;
  /** Victims already touched by swing `swingSeen` (bit per slot). */
  swingSeen: number;
  struck: number;
}

export type ArenaEventType = FxType | 'out';
/** In `who` or `by`: the beast (-1 is nobody). */
export const BEAST_ID = -2;
/** Its bit in the "already touched by this swing" mask, above any slot. */
const BEAST_BIT = 1 << 30;
const BEAST_KEY = 200;
/** `who` acted (or took the blow, for hit, hurt and out); `by` dealt it, -1 if nobody; BEAST_ID is the beast. */
export interface ArenaEvent { type: ArenaEventType; who: number; by: number; x: number; z: number; value: number }

export interface Match {
  tick: number;
  countdown: number;
  list: Gladiator[];
  over: boolean;
  swingId: number;
  fx: FxQueue;
  /** Appended by the steps; the owner drains it. */
  events: ArenaEvent[];
  /** Steps of fight (the countdown does not count). */
  fought: number;
  rules: VoteRules;
  ballot: Ballot;
  /** The arena's public crowd gauge. */
  gauge: number;
  beast: Beast | null;
  /** Draws the beast's gate. */
  rng: RngStream;
}

export interface Entry { slot: number; cls: ClassId }

const STATS: Stats = { damageMult: 1, moveSpeedMult: 1, specialCooldownMult: 1, blockCostMult: 1 };
const idle = newIntent();

function newFxQueue(): FxQueue {
  return { n: 0, list: Array.from({ length: 16 }, () => ({ type: 'swing' as FxType, x: 0, z: 0, value: 0, armored: false })) };
}

export function newMatch(seed: number, entries: readonly Entry[], vote: Partial<VoteRules> = {}): Match {
  const rules: VoteRules = { period: O.vote.period, open: O.vote.open, firstId: 0, ...vote };
  const rng = newStream(seed);
  const n = entries.length;
  // Evenly spread places, dealt in a seeded order.
  const places = entries.map((_, k) => k);
  for (let k = n - 1; k > 0; k--) {
    const j = rngInt(rng, k + 1);
    [places[k], places[j]] = [places[j], places[k]];
  }
  const turn = rngFloat(rng) * Math.PI * 2;
  const list = [...entries].sort((a, b) => a.slot - b.slot).map((e, k): Gladiator => {
    const p = newPlayer(e.cls, O.maxHp);
    const a = turn + (places[k] / n) * Math.PI * 2;
    p.x = Math.cos(a) * O.spawnHalfX;
    p.z = Math.sin(a) * O.spawnHalfZ;
    collideArena(p, CFG.player.radius);
    p.px = p.x; p.pz = p.z;
    p.heading = headingTo(p.x, p.z, ARENA.playerStart.x, ARENA.playerStart.z);
    return { slot: e.slot, p, alive: true, outTick: -1, kills: 0, dealt: 0, swingSeen: -1, struck: 0 };
  });
  return {
    tick: 0, countdown: O.countdown, list, over: false, swingId: 0, fx: newFxQueue(), events: [],
    fought: 0, rules, ballot: newBallot(rules.firstId), gauge: 0, beast: null, rng: newStream(deriveSeed(seed, BEAST_KEY)),
  };
}

function event(m: Match, type: ArenaEventType, who: number, x: number, z: number, value = 0, by = -1): void {
  m.events.push({ type, who, by, x, z, value });
}

/** Takes a gladiator out (killed, or gone). */
export function eliminate(m: Match, g: Gladiator, by: Gladiator | null, source = by ? by.slot : -1): void {
  if (!g.alive) return;
  g.alive = false;
  g.outTick = m.tick;
  g.p.hp = 0;
  g.p.action = 'dead';
  g.p.t = 0;
  g.p.net = 0;
  g.p.invulnerable = true;
  if (by && by !== g) by.kills++;
  event(m, 'out', g.slot, g.p.x, g.p.z, 0, source);
  checkOver(m);
}

function checkOver(m: Match): void {
  let alive = 0;
  for (const g of m.list) if (g.alive) alive++;
  if (alive <= 1) m.over = true;
}

export interface Blow { damage: number; knockback: number; blockable: boolean; stun: number; root: number }

/** One blow of `a` on `v`. True if it landed on flesh. */
export function blow(m: Match, a: Gladiator, v: Gladiator, b: Blow): boolean {
  return wound(m, a, v, b, a.p.x, a.p.z);
}

/** A blow coming from (fromX, fromZ); `a` is null for the beast, which credits nobody. */
function wound(m: Match, a: Gladiator | null, v: Gladiator, b: Blow, fromX: number, fromZ: number): boolean {
  const by = a ? a.slot : BEAST_ID;
  const p = v.p;
  if (!v.alive || m.over) return false;
  if (p.invulnerable) {
    if (p.action === 'roll' && p.iframes <= 0 && !p.dodged) {
      p.dodged = true;
      event(m, 'dodge', v.slot, p.x, p.z, 0, by);
    }
    return false;
  }
  const guard = CLASSES[p.cls].block;
  if (b.blockable && p.action === 'block' && inArc(p, p.heading, fromX, fromZ, guard.arcDeg)) {
    if (p.parryReady && p.t <= guard.perfectWindow) {
      const q = a?.p;
      if (q) {
        q.action = 'stunned'; q.t = 0; q.stun = guard.perfectStagger;
        q.combo = 0; q.comboT = 0; q.buffered = false;
      }
      event(m, 'parry', v.slot, p.x, p.z, 0, by);
      return false;
    }
    const cost = b.damage * guard.staminaPerDamage;
    p.sinceSpend = 0;
    event(m, 'block', v.slot, p.x, p.z, 0, by);
    if (p.stamina >= cost) { p.stamina -= cost; return false; }
    p.stamina = 0;
    p.denied = CFG.ui.deniedBlink;
    p.action = 'stunned'; p.t = 0; p.stun = guard.guardBreakStun;
    return false;
  }
  const dealt = Math.min(p.hp, b.damage);
  p.hp -= dealt;
  if (a) a.dealt += dealt;
  p.flash = 0.2;
  p.iframes = O.hurtIframes;
  p.invulnerable = true;
  p.combo = 0; p.comboT = 0; p.buffered = false;
  const h = headingTo(fromX, fromZ, p.x, p.z);
  const speed = b.knockback * CFG.combat.knockbackDamping;
  p.kx = Math.sin(h) * speed;
  p.kz = Math.cos(h) * speed;
  p.t = 0;
  event(m, 'hurt', v.slot, p.x, p.z, Math.round(dealt), by);
  if (p.hp <= 0) { eliminate(m, v, a, by); return true; }
  p.action = 'stunned';
  p.stun = Math.max(CFG.hurt.stun, b.stun);
  if (b.root > 0) p.net = b.root;
  return true;
}

/** True the first time the current swing of `a` meets the target of this bit. */
function once(a: Gladiator, bit: number): boolean {
  if (a.swingSeen !== a.p.swing) { a.swingSeen = a.p.swing; a.struck = 0; }
  if (a.struck & bit) return false;
  a.struck |= bit;
  return true;
}

function strike(m: Match, a: Gladiator, hit: Strike): void {
  const p = a.p;
  const weapon = CLASSES[p.cls].weapon;
  const r = CFG.player.radius;
  for (const v of m.list) {
    if (v === a || !v.alive) continue;
    const q = v.p;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d > weapon.range + r) continue;
    const touching = d < r * 2 + 0.05;
    if (!touching && !(weapon.shape === 'thrust'
      ? inBand(p.x, p.z, p.heading, weapon.range, weapon.width!, q.x, q.z, r)
      : inArc(p, p.heading, q.x, q.z, weapon.arcDeg!))) continue;
    if (!once(a, 1 << v.slot)) continue;
    blow(m, a, v, { damage: hit.damage, knockback: hit.knockback, blockable: !hit.pierceShield, stun: hit.stun ?? 0, root: 0 });
  }
  const b = m.beast;
  if (!beastAlive(b)) return;
  const br = beastStats(b.kind).radius;
  const d = Math.hypot(b.x - p.x, b.z - p.z);
  if (d > weapon.range + br) return;
  if (d >= r + br + 0.05 && !(weapon.shape === 'thrust'
    ? inBand(p.x, p.z, p.heading, weapon.range, weapon.width!, b.x, b.z, br)
    : inArc(p, p.heading, b.x, b.z, weapon.arcDeg!))) return;
  if (once(a, BEAST_BIT)) hurtBeast(m, a, b, hit.damage);
}

/** Damage dealt to a beast does not count in the ranking. */
function hurtBeast(m: Match, a: Gladiator, b: Beast, damage: number): void {
  if (m.over || b.action === 'enter') return;
  const died = damageBeast(b, damage);
  event(m, 'hit', BEAST_ID, b.x, b.z, Math.round(damage), a.slot);
  if (died) event(m, 'kill', BEAST_ID, b.x, b.z, 0, a.slot);
}

/** Specials go past a raised guard, as they go past the murmillo's shield. */
function special(m: Match, a: Gladiator, s: Special): void {
  const p = a.p;
  const x = s.type === 'throw' ? p.sx : p.x, z = s.type === 'throw' ? p.sz : p.z;
  const reach = (s.type === 'dash' ? s.width! / 2 : s.radius!) + CFG.player.radius;
  for (const v of m.list) {
    if (v === a || !v.alive) continue;
    if (Math.hypot(v.p.x - x, v.p.z - z) > reach) continue;
    if (s.type === 'dash' && !once(a, 1 << v.slot)) continue;
    blow(m, a, v, { damage: s.damage, knockback: s.knockback, blockable: false, stun: s.stun, root: s.root ?? 0 });
  }
  const b = m.beast;
  if (!beastAlive(b)) return;
  const near = (s.type === 'dash' ? s.width! / 2 : s.radius!) + beastStats(b.kind).radius;
  if (Math.hypot(b.x - x, b.z - z) > near) return;
  if (s.type === 'dash' && !once(a, BEAST_BIT)) return;
  hurtBeast(m, a, b, s.damage);
}

function separate(m: Match): void {
  const min = CFG.player.radius * 2;
  for (let i = 0; i < m.list.length; i++) {
    for (let j = i + 1; j < m.list.length; j++) {
      const a = m.list[i], b = m.list[j];
      if (!a.alive || !b.alive) continue;
      let dx = b.p.x - a.p.x, dz = b.p.z - a.p.z;
      let d = Math.hypot(dx, dz);
      if (d >= min) continue;
      if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
      const push = (min - d) / 2;
      a.p.x -= (dx / d) * push; a.p.z -= (dz / d) * push;
      b.p.x += (dx / d) * push; b.p.z += (dz / d) * push;
    }
  }
  for (const g of m.list) if (g.alive) collideArena(g.p, CFG.player.radius);
  const beast = m.beast;
  if (!beastAlive(beast)) return;
  const reach = beastStats(beast.kind).radius;
  const apart = reach + CFG.player.radius;
  for (const g of m.list) {
    if (!g.alive) continue;
    // The gladiator gives way; one pinned against the wall or a column makes the beast step back.
    pushFromBeast(g.p, beast.x, beast.z, beast.kind);
    collideArena(g.p, CFG.player.radius);
    const dx = beast.x - g.p.x, dz = beast.z - g.p.z;
    const d = Math.hypot(dx, dz);
    if (beast.action === 'enter' || d >= apart - 1e-6 || d < 1e-6) continue;
    beast.x = g.p.x + (dx / d) * apart;
    beast.z = g.p.z + (dz / d) * apart;
    collideArena(beast, reach);
  }
}

/** A cheer from the stands. */
export function cheer(m: Match): void {
  m.gauge = cheered(m.gauge);
}

/** Lets a beast in by one of the gates; false if one is still alive. */
export function releaseBeast(m: Match, kind: BeastKind): boolean {
  if (m.over || beastAlive(m.beast)) return false;
  m.beast = newBeast(kind, rngInt(m.rng, ARENA.gates.length));
  event(m, 'roar', BEAST_ID, m.beast.x, m.beast.z);
  return true;
}

/** The gauge cools; a ballot opens every `period` of fight, unless a beast is alive. */
function stepCrowd(m: Match, dt: number): void {
  m.gauge = cooled(m.gauge, dt);
  m.fought++;
  const b = m.ballot;
  if (b.open) {
    b.left -= dt;
    if (b.left > dt / 2) return;
    const choice = closeBallot(b);
    if (choice && choice !== 'nothing') releaseBeast(m, choice);
  } else if (!beastAlive(m.beast) && m.fought % Math.max(1, Math.round(m.rules.period / dt)) === 0) {
    openBallot(b, m.gauge, m.rules.open);
  }
}

const hooks = new WeakMap<Match, BeastHooks>();

function hooksOf(m: Match): BeastHooks {
  let h = hooks.get(m);
  if (!h) {
    h = {
      windup: (x, z) => event(m, 'windup', BEAST_ID, x, z),
      strike: (v) => {
        const b = m.beast!, def = beastStats(b.kind);
        wound(m, null, v as Gladiator, { damage: def.damage, knockback: def.knockback, blockable: true, stun: 0, root: 0 }, b.x, b.z);
      },
    };
    hooks.set(m, h);
  }
  return h;
}

const envs = new WeakMap<Gladiator, GladiatorEnv>();

function envOf(m: Match, g: Gladiator): GladiatorEnv {
  let env = envs.get(g);
  if (!env) {
    env = {
      fx: m.fx, stats: STATS, staminaRegenMult: 1,
      nextSwing: () => ++m.swingId,
      strike: (_p, hit) => strike(m, g, hit),
      special: (_p, s) => special(m, g, s),
    };
    envs.set(g, env);
  }
  return env;
}

/** One fixed step. `intents` is indexed by slot; a missing one stands still. */
export function stepMatch(m: Match, intents: readonly (Intent | undefined)[], dt: number): void {
  m.tick++;
  if (m.countdown > 0) {
    m.countdown = Math.max(0, m.countdown - dt);
    if (m.countdown <= 0) event(m, 'gong', -1, 0, 0);
    return;
  }
  const n = m.list.length;
  // The first to act changes every step, so no seat has the upper hand on a tie.
  for (let k = 0; k < n; k++) {
    const g = m.list[(m.tick + k) % n];
    let i = g.alive && !m.over ? intents[g.slot] : undefined;
    if (!i) { i = idle; idle.aimX = g.p.x; idle.aimZ = g.p.z; }
    stepGladiator(envOf(m, g), g.p, i, dt);
    for (let e = 0; e < m.fx.n; e++) {
      const fx = m.fx.list[e];
      event(m, fx.type, g.slot, fx.x, fx.z, fx.value);
    }
    m.fx.n = 0;
  }
  if (!m.over) stepCrowd(m, dt);
  if (m.beast) {
    if (!m.over) stepBeast(m.beast, m.list, hooksOf(m), dt);
    if (m.beast.action === 'dead' && m.beast.t >= CFG.beasts.corpseTime) m.beast = null;
  }
  separate(m);
  checkOver(m);
  // Time is up: the fight ends even if nobody attacks.
  if (m.tick >= Math.round((O.countdown + O.matchSeconds) / dt)) m.over = true;
  if (m.over && m.ballot.open) { m.ballot.open = false; m.ballot.left = 0; }
}

const outAt = (g: Gladiator): number => (g.alive ? Number.MAX_SAFE_INTEGER : g.outTick);
/** Negative if `a` ranks above `b`, 0 on a draw. Health only counts between survivors (time up). */
const compare = (a: Gladiator, b: Gladiator): number => outAt(b) - outAt(a) || b.p.hp - a.p.hp || b.dealt - a.dealt;

/** From first to last place: survivors (most health first), then the latest out; damage dealt breaks ties. */
export function ranking(m: Match): Gladiator[] {
  return [...m.list].sort((a, b) => compare(a, b) || a.slot - b.slot);
}

/** Each place of an ordered ranking; a draw shares it. */
export function places(order: readonly Gladiator[]): number[] {
  const list: number[] = [];
  order.forEach((g, i) => list.push(i > 0 && compare(order[i - 1], g) === 0 ? list[i - 1] : i + 1));
  return list;
}

/** For a client's prediction: the same moves, touching nobody. */
export function predictionEnv(): GladiatorEnv {
  let swing = 0;
  return { fx: newFxQueue(), stats: STATS, staminaRegenMult: 1, nextSwing: () => ++swing, strike: () => {}, special: () => {} };
}
