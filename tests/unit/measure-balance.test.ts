// Pace of an online match, measured on the server's own simulation (stepMatch) with scripted
// fighters and a scripted crowd, fixed seeds. The full tables (100 PV against config.online.maxHp):
//   MEASURE=1 npx vitest run measure-balance
// Without MEASURE only a small sample runs, as a guard on the pace.
// These bots are not players: no feints, no baiting, no alliances, no running away to win on health.
import { describe, expect, it } from 'vitest';
import { cheer, newMatch, ranking, places, stepMatch, BEAST_ID, type Gladiator, type Match } from '../../shared/sim/arena';
import { beastAlive, beastStats } from '../../shared/sim/beast';
import { ARENA, CFG } from '../../shared/sim/data';
import { angleDiff, headingTo } from '../../shared/sim/geometry';
import { newStream, rngFloat, rngInt, type RngStream } from '../../shared/sim/rng';
import { newIntent, type Intent } from '../../shared/sim/state';
import { castVote } from '../../shared/sim/vote';
import { CLASSES, CLASS_IDS, type ClassId } from '../../shared/sim/weapons';

const DT = 1 / 60;

/** guard, dodge: chance to answer a blow seen coming; reaction: seconds to see it; retreat: chance to step back after attacking; rest: longest step back (s). */
interface Profile { guard: number; dodge: number; reaction: number; retreat: number; rest: number }
const PROFILES = {
  rush: { guard: 0.1, dodge: 0.05, reaction: 0.28, retreat: 0, rest: 1.2 },
  mid: { guard: 0.45, dodge: 0.2, reaction: 0.22, retreat: 0.35, rest: 1.2 },
  careful: { guard: 0.7, dodge: 0.3, reaction: 0.18, retreat: 0.7, rest: 1.2 },
  /** Closer to people sizing each other up: one exchange, then well away. Measured apart. */
  patient: { guard: 0.6, dodge: 0.25, reaction: 0.2, retreat: 1, rest: 8 },
} satisfies Record<string, Profile>;
type Level = keyof typeof PROFILES;
const LEVELS: Level[] = ['rush', 'mid', 'careful'];

class Bot {
  private readonly i: Intent = newIntent();
  private readonly rng: RngStream;
  private seen = new Map<number, number>();
  private plan: 'block' | 'roll' | null = null;
  private foe: Gladiator | null = null;
  private away = 0;
  private side = 1;
  private attacked = false;
  private ring = -1;
  private dodgesRing = false;

  constructor(readonly g: Gladiator, private readonly pro: Profile, seed: number) {
    this.rng = newStream(seed);
  }

  private move(h: number): void {
    const p = this.g.p;
    // Round a column standing just ahead.
    for (const c of ARENA.columns) {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      const off = angleDiff(headingTo(p.x, p.z, c.x, c.z), h);
      if (d < c.radius + 1.4 && Math.abs(off) < 0.9) h = headingTo(p.x, p.z, c.x, c.z) + (off >= 0 ? 1.4 : -1.4);
    }
    this.i.moveX = Math.sin(h);
    this.i.moveZ = Math.cos(h);
  }

  orders(m: Match, tick: number): Intent {
    const i = this.i, p = this.g.p, def = CLASSES[p.cls], pro = this.pro;
    i.moveX = 0; i.moveZ = 0; i.attack = false; i.block = false; i.dodge = false; i.special = false;
    if (!this.g.alive) return i;
    this.away -= DT;

    // Target: the nearest, kept unless another is clearly nearer; a beast at hand comes first.
    let near: Gladiator | null = null, best = Infinity;
    for (const o of m.list) {
      if (o === this.g || !o.alive) continue;
      const d = Math.hypot(o.p.x - p.x, o.p.z - p.z) - (o === this.foe ? 1.5 : 0);
      if (d < best) { best = d; near = o; }
    }
    this.foe = near;
    const b = beastAlive(m.beast) && m.beast.action !== 'enter' ? m.beast : null;
    if (b && b.action === 'windup') {
      const def2 = beastStats(b.kind);
      if (Math.hypot(p.x - b.ringX, p.z - b.ringZ) < def2.strikeRadius + CFG.player.radius + 0.2) {
        const key = Math.round((tick * DT - b.t) * 10);
        if (key !== this.ring) { this.ring = key; this.dodgesRing = rngFloat(this.rng) < 0.25 + pro.guard + pro.dodge; }
        if (this.dodgesRing && b.t >= pro.reaction) {
          i.aimX = b.x; i.aimZ = b.z;
          this.move(headingTo(b.ringX, b.ringZ, p.x, p.z));
          i.dodge = b.t > def2.windup * 0.6 && pro.dodge > 0.1;
          return i;
        }
      }
    }
    if (!near && !b) return i;
    let x = near ? near.p.x : b!.x, z = near ? near.p.z : b!.z, body = CFG.player.radius;
    let d = Math.hypot(x - p.x, z - p.z);
    if (b) {
      const db = Math.hypot(b.x - p.x, b.z - p.z) - beastStats(b.kind).radius;
      if (db < 2 && db < d) { x = b.x; z = b.z; body = beastStats(b.kind).radius; d = Math.hypot(x - p.x, z - p.z); }
    }
    i.aimX = x; i.aimZ = z;

    // A blow seen coming: decided once per swing.
    let threat: Gladiator | null = null;
    for (const o of m.list) {
      if (o === this.g || !o.alive || o.p.action !== 'attack') continue;
      const w = CLASSES[o.p.cls].weapon, hit = w.hits[o.p.combo - 1];
      if (!hit || o.p.t > hit.windup + hit.active) continue;
      if (Math.hypot(o.p.x - p.x, o.p.z - p.z) > w.range + 0.7) continue;
      if (Math.abs(angleDiff(o.p.heading, headingTo(o.p.x, o.p.z, p.x, p.z))) > 1.2) continue;
      if (this.seen.get(o.slot) !== o.p.swing) {
        this.seen.set(o.slot, o.p.swing);
        const r = rngFloat(this.rng);
        this.plan = r < pro.dodge ? 'roll' : r < pro.dodge + pro.guard ? 'block' : null;
      }
      if (o.p.t >= pro.reaction) threat = o;
    }
    if (threat && this.plan) {
      i.aimX = threat.p.x; i.aimZ = threat.p.z;
      if (this.plan === 'block') i.block = true;
      else { i.dodge = true; this.move(headingTo(threat.p.x, threat.p.z, p.x, p.z) + this.side * 1.2); }
      return i;
    }

    // After an attack, or out of breath: a step back.
    if (p.action === 'attack') this.attacked = true;
    else if (this.attacked && p.comboT <= 0) {
      this.attacked = false;
      if (rngFloat(this.rng) < pro.retreat) { this.away = 0.4 + rngFloat(this.rng) * (pro.rest - 0.4); this.side = rngFloat(this.rng) < 0.5 ? -1 : 1; }
    }
    if (pro.retreat > 0 && p.stamina < 25 && this.away <= 0) this.away = 1;
    if (this.away > 0) {
      const edge = Math.hypot(p.x / ARENA.playable.halfX, p.z / ARENA.playable.halfZ) > 0.8;
      this.move(headingTo(x, z, p.x, p.z) + this.side * (edge || d > 6 ? 1.7 : 0.4));
      return i;
    }

    const s = def.special;
    const reach = s.type === 'burst' ? s.radius! - 0.4 : s.type === 'dash' ? s.distance! - 0.8 : s.distance!;
    if (p.specialCooldown <= 0 && d < reach) {
      i.special = true;
      if (s.type !== 'burst') return i;
    }
    const range = def.weapon.range + body;
    if (d > range - 0.35) this.move(headingTo(p.x, p.z, x, z));
    // A raised guard in front: the wiser ones walk round it.
    if (near && near.p.action === 'block' && d < range && x === near.p.x && rngFloat(this.rng) < pro.guard
      && Math.abs(angleDiff(near.p.heading, headingTo(x, z, p.x, p.z))) < 1) {
      this.move(headingTo(p.x, p.z, x, z) + this.side * 1.5);
      return i;
    }
    if (d <= range) i.attack = (tick + this.g.slot * 2) % 6 === 0;
    return i;
  }
}

/**
 * `crowd`: three spectators cheer every 2 s and vote a beast at every ballot (the most they can do).
 * `period`: seconds between ballots, shorter than the game's to measure the beasts in short fights.
 */
interface Setup { seed: number; classes: ClassId[]; levels: Level[]; crowd: boolean; period?: number }
interface Result {
  /** Seconds of fight. */
  time: number;
  beforeLimit: boolean;
  /** Seconds of fight at each knock-out. */
  outs: number[];
  beastOuts: number;
  beasts: number;
  /** Share of the win per class (a draw is split). */
  won: { cls: ClassId; share: number }[];
}

function play(s: Setup): Result {
  const m = newMatch(s.seed, s.classes.map((cls, slot) => ({ slot, cls })), s.period ? { period: s.period, open: 5 } : {});
  const bots = m.list.map((g) => new Bot(g, PROFILES[s.levels[g.slot]], s.seed * 31 + g.slot + 1));
  const stands = newStream(s.seed * 17 + 5);
  const intents: Intent[] = [];
  const outs: number[] = [];
  let beastOuts = 0, beasts = 0, tick = 0;
  while (!m.over) {
    if (m.countdown <= 0) for (const b of bots) intents[b.g.slot] = b.orders(m, tick);
    if (s.crowd && m.countdown <= 0) {
      if (tick % 120 === 0) for (let k = 0; k < 3; k++) cheer(m);
      const v = m.ballot;
      if (v.open && v.voters.size === 0) castVote(v, v.id, 'crowd', v.options[rngInt(stands, v.options.length - 1)]);
    }
    stepMatch(m, intents, DT);
    for (const e of m.events) {
      if (e.type === 'roar') beasts++;
      if (e.type !== 'out') continue;
      outs.push(m.fought * DT);
      if (e.by === BEAST_ID) beastOuts++;
    }
    m.events.length = 0;
    tick++;
  }
  const order = ranking(m), place = places(order);
  const first = order.filter((_, k) => place[k] === 1);
  return {
    time: m.fought * DT, beforeLimit: m.fought * DT < CFG.online.matchSeconds - 0.5, outs, beastOuts, beasts,
    won: first.map((g) => ({ cls: g.p.cls, share: 1 / first.length })),
  };
}

/** Duels: every pair of different classes and the mirrors, every level against itself and the others. */
function duels(seeds: number, crowd: boolean, level?: Level): Setup[] {
  const list: Setup[] = [];
  let seed = 100;
  for (let a = 0; a < CLASS_IDS.length; a++) {
    for (let b = a; b < CLASS_IDS.length; b++) {
      for (const la of level ? [level] : LEVELS) {
        for (const lb of level ? [level] : LEVELS) {
          for (let k = 0; k < seeds; k++) list.push({ seed: ++seed, classes: [CLASS_IDS[a], CLASS_IDS[b]], levels: [la, lb], crowd });
        }
      }
    }
  }
  return list;
}

/** Five fighters, one per class, in a turning order; levels drawn from the seed unless all the same. */
function melees(count: number, crowd: boolean, level?: Level): Setup[] {
  return Array.from({ length: count }, (_, k) => {
    const draw = newStream(5000 + k);
    return {
      seed: 5000 + k, crowd,
      classes: CLASS_IDS.map((_, i) => CLASS_IDS[(i + k) % CLASS_IDS.length]),
      levels: CLASS_IDS.map(() => level ?? LEVELS[Math.floor(rngFloat(draw) * LEVELS.length)]),
    };
  });
}

const median = (v: number[]): number => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : NaN);
const percent = (v: number): string => `${Math.round(v * 100)} %`;

function row(name: string, setups: Setup[]): string {
  const runs = setups.map(play);
  const outs = runs.flatMap((r) => r.outs);
  const wins = CLASS_IDS.map((cls) => {
    // Out of the fights where this class met another one.
    let won = 0, played = 0;
    runs.forEach((r, k) => {
      const classes = setups[k].classes;
      if (!classes.includes(cls) || classes.every((c) => c === cls)) return;
      played++;
      for (const w of r.won) if (w.cls === cls) won += w.share;
    });
    return percent(won / played);
  });
  return [
    name, runs.length, percent(runs.filter((r) => r.beforeLimit).length / runs.length),
    `${median(runs.map((r) => r.time)).toFixed(0)} s`,
    `${median(runs.filter((r) => r.outs.length).map((r) => r.outs[0])).toFixed(0)} s`,
    percent(runs.filter((r) => r.beasts > 0).length / runs.length),
    percent(runs.reduce((n, r) => n + r.beastOuts, 0) / Math.max(1, outs.length)),
    ...wins,
  ].join(' | ');
}

function table(hp: number): string {
  const kept = CFG.online.maxHp;
  CFG.online.maxHp = hp;
  const lines = [`--- ${hp} PV ---`, `series | fights | KO before ${CFG.online.matchSeconds} s | median length | first KO | saw a beast | KOs by beast | ${CLASS_IDS.join(' | ')}`];
  for (const crowd of [false, true]) {
    const tag = crowd ? 'beasts' : 'no beast';
    lines.push(row(`duel, ${tag}`, duels(3, crowd)));
    for (const level of [...LEVELS, 'patient' as const]) lines.push(row(`duel ${level}, ${tag}`, duels(10, crowd, level)));
    lines.push(row(`5 mixed, ${tag}`, melees(300, crowd)));
    for (const level of [...LEVELS, 'patient' as const]) lines.push(row(`5 ${level}, ${tag}`, melees(100, crowd, level)));
  }
  // Beasts from the first seconds, to weigh their blows.
  lines.push(row('5 mixed, beast every 10 s', melees(300, true).map((s) => ({ ...s, period: 10 }))));
  lines.push(row('duel, beast every 10 s', duels(3, true).map((s) => ({ ...s, period: 10 }))));
  CFG.online.maxHp = kept;
  return lines.join('\n');
}

/** How much health (about the same as dividing every blow) fights of 5 need to reach the first beast. */
function sweep(): string {
  const kept = CFG.online.maxHp;
  const lines = ['--- sweep, 5 mixed with beasts: PV | fights | KO before limit | median length | first KO | saw a beast | KOs by beast ---'];
  for (const hp of [300, 400, 600, 800]) {
    CFG.online.maxHp = hp;
    lines.push(row(String(hp), melees(100, true)).split(' | ').slice(0, 7).join(' | '));
  }
  CFG.online.maxHp = kept;
  return lines.join('\n');
}

describe('pace of an online match', () => {
  it('is the same for the same seed', () => {
    const setup = melees(1, true)[0];
    expect(play(setup)).toEqual(play(setup));
  });

  it('most fights of 5 end by knock-out, and do not end in the first seconds', () => {
    const runs = melees(20, false).map(play);
    expect(runs.filter((r) => r.beforeLimit).length).toBeGreaterThanOrEqual(16);
    expect(median(runs.map((r) => r.time))).toBeGreaterThan(15);
  });

  it.runIf(process.env.MEASURE)('prints the tables', () => {
    process.stdout.write(`\n${table(100)}\n${table(CFG.online.maxHp)}\n${sweep()}\n`);
  }, 600_000);
});
