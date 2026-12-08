// Plain data of a run. Everything is allocated once in newWorld and reset in place.
import { CFG, ARENA, WAVES } from './data';
import { newStreams, seedStreams, type RngStreams } from './rng';
import { DEFAULT_CLASS, type ClassId } from './weapons';

export type Screen = 'title' | 'select' | 'play' | 'upgrade' | 'pause' | 'victory' | 'defeat';
export type WavePhase = 'intro' | 'fight' | 'clear' | 'upgrade' | 'done';
export type PlayerAction = 'idle' | 'move' | 'attack' | 'block' | 'roll' | 'special' | 'stunned' | 'netted' | 'dead';
export type EnemyKind = 'retiarius' | 'murmillo' | 'boss';
export type EnemyAction = 'enter' | 'orbit' | 'approach' | 'walk' | 'windup' | 'attack' | 'recovery' | 'retreat' | 'stunned' | 'roar' | 'dead';
export type BossAttack = 'thrust' | 'net' | 'slam';
export type TelegraphKind = 'band' | 'disc' | 'ring';

export type FxType =
  | 'swing' | 'hit' | 'kill' | 'shield' | 'block' | 'parry' | 'dodge' | 'roll' | 'special' | 'hurt' | 'denied'
  | 'windup' | 'gong' | 'clear' | 'roar' | 'favor' | 'victory' | 'defeat';

/** Cosmetic events of the simulation, in a fixed pool. The view and the sound drain it; rules never read it. */
export interface FxQueue { n: number; list: { type: FxType; x: number; z: number; value: number; armored: boolean }[] }

export function emit(w: { fx: FxQueue }, type: FxType, x = 0, z = 0, value = 0, armored = false): void {
  const q = w.fx;
  if (q.n >= q.list.length) return;
  const e = q.list[q.n++];
  e.type = type; e.x = x; e.z = z; e.value = value; e.armored = armored;
}

export interface Crowd {
  excitement: number; favor: boolean; favorLeft: number;
  sinceGain: number; sinceKill: number;
}

/** One step of orders, filled by the keyboard/mouse or by the bot. */
export interface Intent {
  moveX: number; moveZ: number;      // world axes, length <= 1
  aimX: number; aimZ: number;        // ground point aimed at
  attack: boolean; dodge: boolean; special: boolean; // pressed this step
  block: boolean;                    // held
  pause: boolean; confirm: boolean;
  card: number;                      // upgrade card or class, from 0; -1 none
  nav: number;                       // class selection: -1 left, 1 right
}

export function newIntent(): Intent {
  return { moveX: 0, moveZ: 0, aimX: 0, aimZ: 1, attack: false, dodge: false, special: false, block: false, pause: false, confirm: false, card: -1, nav: 0 };
}

export interface Player {
  cls: ClassId;
  x: number; z: number; px: number; pz: number;
  heading: number;                   // radians, forward = (sin h, cos h)
  kx: number; kz: number;            // knockback velocity
  hp: number; hpMax: number;
  stamina: number; staminaMax: number; sinceSpend: number;
  action: PlayerAction;
  t: number;                         // time in the current action
  combo: number;                     // 0 none, 1..3 current or last hit
  comboT: number;                    // remaining window to chain
  buffered: boolean;
  swing: number;                     // id of the current swing
  rollX: number; rollZ: number;
  stun: number; iframes: number; net: number;
  specialCooldown: number;
  specialHits: number;               // pulses already dealt by the current special
  sx: number; sz: number;            // where the current special lands
  invulnerable: boolean;
  denied: number;                    // stamina bar blink time left
  flash: number;                     // hit flash time left
  sinceBlock: number; parryReady: boolean; dodged: boolean;
  swingHits: number;                 // enemies touched by the current swing
}

export interface Stats {
  damageMult: number; moveSpeedMult: number; specialCooldownMult: number; blockCostMult: number;
}

export interface Enemy {
  active: boolean; id: number; kind: EnemyKind; variant: number;
  x: number; z: number; px: number; pz: number; heading: number;
  kx: number; kz: number;
  hp: number; hpMax: number; dmgMult: number;
  action: EnemyAction; t: number;
  attack: '' | BossAttack;
  token: boolean; cooldown: number; stun: number;
  lastSwing: number; flash: number;
  root: number;                      // time left unable to move
  gate: number; goalX: number; goalZ: number;
  orbitDir: number; orbitT: number;
  stuck: number; hitDone: boolean; travelled: number;
}

export interface Telegraph {
  active: boolean; kind: TelegraphKind; attack: BossAttack;
  x: number; z: number; heading: number;
  t: number; lead: number; progress: number;
}

export interface World {
  seed: number; fixedSeed: boolean; rng: RngStreams;
  classId: ClassId;                  // chosen class, kept from run to run
  selected: number;                  // highlighted card of the class selection
  runId: number;                     // changes on every reset (the view snaps its camera)
  screen: Screen; resumeScreen: Screen; screenT: number;
  time: number; score: number; kills: number;
  wave: { index: number; phase: WavePhase; t: number; group: number; sinceGroup: number; breakT: number; hit: boolean };
  player: Player; stats: Stats;
  enemies: Enemy[];
  telegraph: Telegraph;
  boss: { history: [string, string]; pause: number; phase: 1 | 2; summon: boolean; message: number };
  crowd: Crowd;
  fx: FxQueue;
  hitStop: number;                   // simulation freeze left
  latch: { attack: boolean; dodge: boolean; special: boolean }; // presses made during a freeze
  upgrades: { offered: string[]; taken: string[]; levels: Record<string, number>; offers: number };
  gates: number[];                   // time left open, per gate of arena.json
  endT: number;                      // delay before the victory / defeat screen, < 0 when idle
  nextId: number; swingId: number; god: boolean;
}

function newEnemy(): Enemy {
  return {
    active: false, id: 0, kind: 'retiarius', variant: 0, x: 0, z: 0, px: 0, pz: 0, heading: 0, kx: 0, kz: 0,
    hp: 0, hpMax: 0, dmgMult: 1, action: 'dead', t: 0, attack: '', token: false, cooldown: 0, stun: 0,
    lastSwing: 0, flash: 0, root: 0, gate: 0, goalX: 0, goalZ: 0, orbitDir: 1, orbitT: 0, stuck: 0, hitDone: false, travelled: 0,
  };
}

/** `maxHp`: the online arena gives its own (config.online.maxHp). */
export function newPlayer(cls: ClassId, maxHp: number = CFG.player.maxHp): Player {
  return {
    cls,
    x: 0, z: 0, px: 0, pz: 0, heading: 0, kx: 0, kz: 0, hp: maxHp, hpMax: maxHp,
    stamina: CFG.stamina.max, staminaMax: CFG.stamina.max, sinceSpend: 99, action: 'idle', t: 0, combo: 0, comboT: 0,
    buffered: false, swing: 0, rollX: 0, rollZ: 1, stun: 0, iframes: 0, net: 0, specialCooldown: 0, specialHits: 0, sx: 0, sz: 0,
    invulnerable: false, denied: 0, flash: 0, sinceBlock: 99, parryReady: false, dodged: false, swingHits: 0,
  };
}

export function newWorld(seed: number, fixedSeed = false): World {
  const w: World = {
    seed, fixedSeed, rng: newStreams(seed), classId: DEFAULT_CLASS, selected: 0, runId: 0, screen: 'title', resumeScreen: 'play', screenT: 0,
    time: 0, score: 0, kills: 0,
    wave: { index: 1, phase: 'intro', t: 0, group: 0, sinceGroup: 0, breakT: 0, hit: false },
    player: newPlayer(DEFAULT_CLASS), stats: { damageMult: 1, moveSpeedMult: 1, specialCooldownMult: 1, blockCostMult: 1 },
    enemies: Array.from({ length: CFG.limits.maxEnemies }, newEnemy),
    telegraph: { active: false, kind: 'band', attack: 'thrust', x: 0, z: 0, heading: 0, t: 0, lead: 1, progress: 0 },
    boss: { history: ['', ''], pause: 0, phase: 1, summon: false, message: 0 },
    crowd: { excitement: 0, favor: false, favorLeft: 0, sinceGain: 0, sinceKill: 99 },
    fx: { n: 0, list: Array.from({ length: 48 }, () => ({ type: 'swing' as FxType, x: 0, z: 0, value: 0, armored: false })) },
    hitStop: 0, latch: { attack: false, dodge: false, special: false },
    upgrades: { offered: [], taken: [], levels: {}, offers: 0 },
    gates: ARENA.gates.map(() => 0), endT: -1, nextId: 1, swingId: 0, god: false,
  };
  resetRun(w, seed);
  return w;
}

/** Everything back to zero, wave 1 intro. The screen is left to the caller. */
export function resetRun(w: World, seed: number): void {
  w.seed = seed;
  seedStreams(w.rng, seed);
  w.runId++;
  w.time = 0; w.score = 0; w.kills = 0;
  w.fx.n = 0;
  w.crowd.excitement = 0; w.crowd.favor = false; w.crowd.favorLeft = 0; w.crowd.sinceGain = 0; w.crowd.sinceKill = 99;
  Object.assign(w.player, newPlayer(w.classId));
  w.player.x = w.player.px = ARENA.playerStart.x;
  w.player.z = w.player.pz = ARENA.playerStart.z;
  w.stats.damageMult = 1; w.stats.moveSpeedMult = 1; w.stats.specialCooldownMult = 1; w.stats.blockCostMult = 1;
  w.upgrades.offered.length = 0; w.upgrades.taken.length = 0; w.upgrades.offers = 0;
  for (const u of CFG.upgrades) w.upgrades.levels[u.id] = 0;
  w.nextId = 1; w.swingId = 0; w.god = false;
  startWave(w, 1);
}

export function clearEnemies(w: World): void {
  for (const e of w.enemies) { e.active = false; e.token = false; e.action = 'dead'; }
  w.telegraph.active = false;
}

export function startWave(w: World, index: number): void {
  clearEnemies(w);
  const v = w.wave;
  v.index = Math.min(WAVES.length, Math.max(1, Math.floor(index)));
  v.phase = 'intro'; v.t = 0; v.group = 0; v.sinceGroup = 0; v.breakT = 0; v.hit = false;
  w.boss.phase = 1; w.boss.summon = false; w.boss.message = 0;
  w.hitStop = 0; w.latch.attack = w.latch.dodge = w.latch.special = false;
  emit(w, 'gong');
  w.player.specialCooldown = 0;
  w.endT = -1;
  w.boss.history[0] = ''; w.boss.history[1] = ''; w.boss.pause = CFG.boss.pauseMin;
  for (let i = 0; i < w.gates.length; i++) w.gates[i] = 0;
}

export function setScreen(w: World, s: Screen): void {
  w.screen = s;
  w.screenT = 0;
}

/** Enemies still to be beaten that are on the sand (or walking in). */
export function aliveCount(w: World): number {
  let n = 0;
  for (const e of w.enemies) if (e.active && e.action !== 'dead') n++;
  return n;
}

export function queuedCount(w: World): number {
  const groups = WAVES[w.wave.index - 1].groups;
  let n = 0;
  for (let i = w.wave.group; i < groups.length; i++) for (const g of groups[i].enemies) n += g.count;
  return n;
}
