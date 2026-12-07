import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/engine/loop';
import { CFG, WAVES } from '../../shared/sim/data';
import { aliveCount, newIntent, newWorld, startRun, startWave, stepWorld, type World } from '../../shared/sim/world';
import { attackerLimit, spawnEnemy } from '../../shared/sim/enemies';

const sec = (s: number): number => Math.round(s / STEP);
const tokens = (w: World): number => w.enemies.filter((e) => e.active && e.action !== 'dead' && e.token).length;

function run(w: World, seconds: number, each: () => void = () => {}): void {
  const i = newIntent();
  for (let k = 0; k < sec(seconds); k++) { stepWorld(w, i, STEP); w.fx.n = 0; each(); }
}

describe('wave 1 is gentle', () => {
  it('never has more than 3 enemies nor 2 groups close together, and one attacker at a time', () => {
    const w = newWorld(1);
    startRun(w);
    w.god = true;
    let alive = 0, attackers = 0, last = 0, gap = Infinity;
    run(w, 90, () => {
      alive = Math.max(alive, aliveCount(w));
      attackers = Math.max(attackers, tokens(w));
      if (w.wave.group > last) { if (last > 0) gap = Math.min(gap, w.time); last = w.wave.group; }
    });
    expect(alive).toBeLessThanOrEqual(3);
    expect(attackers).toBeLessThanOrEqual(1);
    expect(gap).toBeGreaterThan(7);
  });

  it('opens with 3 s of invulnerability', () => {
    const w = newWorld(1);
    startRun(w);
    run(w, CFG.waves.introDuration + 2.8);
    expect(w.player.invulnerable).toBe(true);
    run(w, 0.5);
    expect(w.player.iframes).toBe(0);
  });

  it('a gladiator who does nothing lasts more than a minute', () => {
    const w = newWorld(1);
    startRun(w);
    run(w, CFG.waves.introDuration + 60);
    expect(w.player.hp).toBeGreaterThan(0);
  });
});

describe('no pile around the gladiator', () => {
  it('lets at most 3 attack while the others circle at range', () => {
    const w = newWorld(1);
    startRun(w);
    startWave(w, 3);
    w.god = true;
    for (let i = 0; i < 8; i++) spawnEnemy(w, i < 3 ? 'murmillo' : 'retiarius', 5 + (i % 3), -2 + i * 0.5, 0);
    w.wave.phase = 'fight';
    w.wave.group = WAVES[2].groups.length;
    let attackers = 0, crowded = 0, samples = 0, t = 0;
    run(w, 40, () => {
      attackers = Math.max(attackers, tokens(w));
      if ((t += STEP) < 10) return;
      samples++;
      crowded += w.enemies.filter((e) => e.active && !e.token && e.action !== 'retreat' && Math.hypot(e.x - w.player.x, e.z - w.player.z) < 2.5).length;
    });
    expect(attackerLimit(w)).toBeLessThanOrEqual(3);
    expect(attackers).toBeLessThanOrEqual(attackerLimit(w));
    expect(crowded / samples).toBeLessThan(0.7);
  });
});
