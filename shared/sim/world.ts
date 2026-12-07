// The run: screens, waves, and one fixed step of the whole simulation. Pure and deterministic.
import { ARENA, CFG, GATE_MIN_DISTANCE, WAVES } from './data';
import { stepPlayer } from './player';
import { spawnEnemy, stepEnemies } from './enemies';
import { applyUpgrade, drawOffer } from './upgrades';
import { rngInt } from './rng';
import { stepCrowd } from './crowd';
import { CLASS_IDS, type ClassId } from './weapons';
import { aliveCount, emit, resetRun, setScreen, startWave, type EnemyKind, type Intent, type World } from './state';

export { newWorld, newIntent, setScreen, startWave, aliveCount, queuedCount } from './state';
export type * from './state';

/** The class selection, on the class of the last run. */
export function openSelect(w: World): void {
  w.selected = Math.max(0, CLASS_IDS.indexOf(w.classId));
  setScreen(w, 'select');
}

export function startRun(w: World, classId: ClassId = w.classId): void {
  w.classId = classId;
  resetRun(w, w.seed);
  setScreen(w, 'play');
}

/** Replay / restart: everything back to zero, seed + 1 unless the address fixes it. */
export function restartRun(w: World): void {
  resetRun(w, w.fixedSeed ? w.seed : w.seed + 1);
  setScreen(w, 'play');
}

export function toTitle(w: World): void {
  resetRun(w, w.fixedSeed ? w.seed : w.seed + 1);
  setScreen(w, 'title');
}

export function togglePause(w: World): void {
  if (w.screen === 'pause') setScreen(w, w.resumeScreen);
  else if (w.screen === 'play' || w.screen === 'upgrade') { w.resumeScreen = w.screen; setScreen(w, 'pause'); }
}

export function pickUpgrade(w: World, index: number): boolean {
  if (w.screen !== 'upgrade') return false;
  const id = w.upgrades.offered[index];
  if (id === undefined) return false;
  applyUpgrade(w, id);
  w.upgrades.offered.length = 0;
  startWave(w, w.wave.index + 1);
  setScreen(w, 'play');
  return true;
}

/** A random allowed gate not too close to the player, else the farthest. */
function chooseGate(w: World, wanted: string, allowed: readonly string[]): number {
  if (wanted !== 'random') return Math.max(0, ARENA.gates.findIndex((g) => g.id === wanted));
  const list: number[] = [];
  let farthest = 0, best = -1;
  ARENA.gates.forEach((g, i) => {
    if (!allowed.includes(g.id)) return;
    const d = Math.hypot(g.entry.x - w.player.x, g.entry.z - w.player.z);
    if (d > best) { best = d; farthest = i; }
    if (d >= GATE_MIN_DISTANCE) list.push(i);
  });
  return list.length > 0 ? list[rngInt(w.rng.sim, list.length)] : farthest;
}

type Group = (typeof WAVES)[number]['groups'][number];

/** The group enters, unless it would exceed the enemy limit (it then waits and returns false). */
function enterGroup(w: World, group: Group): boolean {
  const wave = WAVES[w.wave.index - 1];
  let size = 0;
  for (const g of group.enemies) size += g.count;
  if (aliveCount(w) + size > Math.min(CFG.limits.maxEnemies, 'maxAlive' in wave ? Number(wave.maxAlive) : CFG.limits.maxEnemies)) return false;
  const gi = chooseGate(w, group.gate, wave.gates);
  const gate = ARENA.gates[gi];
  let n = 0;
  for (const g of group.enemies) {
    for (let c = 0; c < g.count; c++, n++) {
      const slot = gate.spawnSlots[n % gate.spawnSlots.length];
      const e = spawnEnemy(w, g.kind as EnemyKind, slot.x, slot.z, g.variant, wave.hpMult, wave.dmgMult);
      if (!e) continue;
      const side = ((n % 3) - 1) * 0.9;
      e.action = 'enter';
      e.gate = gi;
      e.goalX = gate.entry.x - gate.inward.z * side;
      e.goalZ = gate.entry.z + gate.inward.x * side;
    }
  }
  w.gates[gi] = 1;
  return true;
}

function spawnGroup(w: World): void {
  const v = w.wave;
  if (!enterGroup(w, WAVES[v.index - 1].groups[v.group])) return;
  if (v.group > 0) w.player.hp = Math.min(w.player.hpMax, w.player.hp + CFG.waves.healPerGroup);
  v.group++;
  v.sinceGroup = 0;
  v.breakT = 0;
}

function stepWaves(w: World, dt: number): void {
  const v = w.wave;
  v.t += dt;
  const groups = WAVES[v.index - 1].groups;
  if (v.phase === 'intro') {
    if (v.t >= CFG.waves.introDuration) {
      v.phase = 'fight';
      v.t = 0;
      // The run opens with a few seconds nothing can hurt.
      if (v.index === 1) w.player.iframes = CFG.waves.startInvulnerability;
      spawnGroup(w);
    }
  } else if (v.phase === 'fight') {
    v.sinceGroup += dt;
    if (w.boss.summon) { // phase 2 reinforcements
      const wave = WAVES[v.index - 1];
      w.boss.summon = false;
      for (const g of ('reinforcements' in wave ? wave.reinforcements : undefined) ?? []) if (!enterGroup(w, g)) w.boss.summon = true;
    }
    if (v.group < groups.length) {
      // Few enemies left: a short breather, then the next group. Too slow a fight: it comes anyway.
      if (aliveCount(w) <= CFG.waves.nextGroupAlive) v.breakT += dt;
      const wave = WAVES[v.index - 1];
      const rested = v.sinceGroup >= ('minGroupGap' in wave ? Number(wave.minGroupGap) : 0);
      if (rested && (v.breakT >= CFG.waves.groupBreak || v.sinceGroup >= CFG.waves.nextGroupDelay)) spawnGroup(w);
    } else if (aliveCount(w) === 0) {
      v.t = 0;
      w.score += CFG.score.waveClear * v.index + (v.hit ? 0 : CFG.score.flawlessWave);
      w.telegraph.active = false;
      if (v.index >= WAVES.length) {
        v.phase = 'done';
        w.score += CFG.score.victory + CFG.score.perHpLeft * Math.round(w.player.hp);
        w.endT = CFG.flow.victoryDelay;
      } else {
        v.phase = 'clear';
        emit(w, 'clear');
        w.player.hp = Math.min(w.player.hpMax, w.player.hp + CFG.waves.healBetween);
      }
    }
  } else if (v.phase === 'clear' && v.t >= CFG.waves.clearDuration) {
    v.phase = 'upgrade';
    drawOffer(w);
    setScreen(w, 'upgrade');
  }
}

export function stepWorld(w: World, i: Intent, dt: number): void {
  w.screenT += dt;
  const armed = w.screenT >= CFG.ui.menuArmDelay;
  switch (w.screen) {
    case 'title':
      if (i.confirm || i.attack) openSelect(w);
      return;
    case 'select': {
      const n = CLASS_IDS.length;
      if (i.pause) setScreen(w, 'title');
      else if (i.card >= 0 && i.card < n) startRun(w, CLASS_IDS[i.card]);
      else if (i.confirm) startRun(w, CLASS_IDS[w.selected]);
      else if (i.nav !== 0) w.selected = (w.selected + i.nav + n) % n;
      return;
    }
    case 'pause':
      if (i.pause) togglePause(w);
      return;
    case 'upgrade':
      if (i.pause) togglePause(w);
      else if (i.card >= 0 && armed) pickUpgrade(w, i.card);
      return;
    case 'victory':
    case 'defeat':
      if (i.confirm && armed) restartRun(w);
      return;
    case 'play':
      break;
  }
  if (i.pause) { togglePause(w); return; }
  // Hit-stop: the simulation holds still for a few steps; presses are kept for the next live one.
  if (w.hitStop > 0) {
    w.hitStop -= dt;
    w.latch.attack ||= i.attack; w.latch.dodge ||= i.dodge; w.latch.special ||= i.special;
    const p = w.player;
    p.px = p.x; p.pz = p.z;
    for (const e of w.enemies) { e.px = e.x; e.pz = e.z; }
    return;
  }
  i.attack ||= w.latch.attack; i.dodge ||= w.latch.dodge; i.special ||= w.latch.special;
  w.latch.attack = w.latch.dodge = w.latch.special = false;
  w.boss.message = Math.max(0, w.boss.message - dt);
  for (let g = 0; g < w.gates.length; g++) w.gates[g] = Math.max(0, w.gates[g] - dt);
  if (w.endT < 0) w.time += dt;
  stepPlayer(w, i, dt);
  stepEnemies(w, dt);
  if (w.endT >= 0) {
    w.endT -= dt;
    if (w.endT <= 0) {
      w.endT = -1;
      const end = w.player.action === 'dead' ? 'defeat' : 'victory';
      setScreen(w, end);
      emit(w, end);
    }
    return;
  }
  if (w.wave.phase === 'fight') stepCrowd(w, dt); // frozen between waves
  stepWaves(w, dt);
}
