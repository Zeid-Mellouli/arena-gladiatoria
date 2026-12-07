import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/engine/loop';
import { CFG, WAVES } from '../../shared/sim/data';
import { newIntent, newWorld, pickUpgrade, restartRun, startRun, startWave, stepWorld, type Intent, type World } from '../../shared/sim/world';
import { chooseBossAttack, spawnEnemy } from '../../shared/sim/enemies';
import { damagePlayer, killEnemy } from '../../shared/sim/combat';
import { drawOffer } from '../../shared/sim/upgrades';
import { botIntent } from '../../shared/sim/bot';
import { snapshot } from '../../shared/sim/snapshot';

function game(seed = 1): { w: World; i: Intent; run(n: number, f?: () => void): void } {
  const w = newWorld(seed);
  startRun(w);
  const i = newIntent();
  return {
    w, i,
    run(n, f) {
      for (let k = 0; k < n; k++) {
        f?.();
        stepWorld(w, i, STEP);
        i.attack = i.dodge = i.special = i.pause = i.confirm = false;
        i.card = -1;
      }
    },
  };
}
const sec = (s: number): number => Math.round(s / STEP);

describe('gladiator', () => {
  it('moves at moveSpeed and stays inside the arena', () => {
    const g = game();
    g.i.moveX = 1;
    g.run(60);
    expect(g.w.player.x).toBeCloseTo(CFG.classes.sword.moveSpeed, 3);
    g.run(600);
    expect(g.w.player.x).toBeLessThanOrEqual(13);
  });

  it('chains the 3-hit combo through the click buffer: 46 damage kills a retiarius', () => {
    const g = game();
    const e = spawnEnemy(g.w, 'retiarius', 0, 1.4, 0)!;
    g.i.aimZ = 5;
    let max = 0;
    let n = 0;
    g.run(130, () => {
      g.i.attack = n++ % 6 === 0;
      e.x = 0; e.z = 1.4; e.cooldown = 99;
      max = Math.max(max, g.w.player.combo);
    });
    expect(max).toBe(3);
    expect(e.action).toBe('dead');
    expect(g.w.kills).toBe(1);
    expect(g.w.score).toBeGreaterThan(CFG.score.kill.retiarius); // style points on top
  });

  it('a frontal block costs stamina instead of health, a back blow does not', () => {
    const g = game();
    g.i.block = true; g.i.aimZ = 5;
    g.run(20);
    expect(damagePlayer(g.w, 20, 0, 2, true, 0)).toBe('blocked');
    expect(g.w.player.stamina).toBe(80);
    expect(g.w.player.hp).toBe(100);
    expect(damagePlayer(g.w, 20, 0, -2, true, 0)).toBe('hit');
    expect(g.w.player.hp).toBe(80);
    expect(g.w.player.action).toBe('stunned');
    expect(damagePlayer(g.w, 20, 0, 2, true, 0)).toBe('ignored');
  });

  it('breaks the guard when stamina is too low', () => {
    const g = game();
    g.i.block = true; g.i.aimZ = 5;
    g.run(20);
    g.w.player.stamina = 5;
    expect(damagePlayer(g.w, 20, 0, 2, true, 0)).toBe('broken');
    expect(g.w.player.stamina).toBe(0);
    expect(g.w.player.hp).toBe(100);
  });

  it('rolls away from the cursor, invulnerable in the middle, for 25 stamina', () => {
    const g = game();
    g.i.aimZ = 5; g.i.dodge = true;
    g.run(1);
    expect(g.w.player.stamina).toBe(75);
    g.run(10);
    expect(g.w.player.invulnerable).toBe(true);
    g.run(30);
    expect(g.w.player.z).toBeLessThan(-3);
    expect(g.w.player.invulnerable).toBe(false);
  });

  it('whirlwind hits all around then recharges; ready again at a new wave', () => {
    const g = game();
    const a = spawnEnemy(g.w, 'retiarius', 0, 2, 0)!;
    const b = spawnEnemy(g.w, 'retiarius', 0, -2, 0)!;
    g.i.special = true;
    g.run(20);
    expect(a.hp).toBe(40 - CFG.classes.sword.special.damage);
    expect(b.hp).toBe(40 - CFG.classes.sword.special.damage);
    expect(g.w.player.specialCooldown).toBeGreaterThan(11);
    startWave(g.w, 2);
    expect(g.w.player.specialCooldown).toBe(0);
  });
});

describe('enemies', () => {
  it('never more than 2 attackers, and every thrust is announced for at least 0.5 s', () => {
    const g = game();
    g.w.god = true;
    startWave(g.w, 4);
    const windups = new Map<number, number>();
    let attacks = 0;
    g.run(sec(90), () => {
      expect(g.w.enemies.filter((e) => e.active && e.token).length).toBeLessThanOrEqual(2);
      for (const e of g.w.enemies) {
        if (!e.active) continue;
        if (e.action === 'windup') windups.set(e.id, e.t);
        else if (e.action === 'attack' && windups.has(e.id)) {
          expect(windups.get(e.id)!).toBeGreaterThanOrEqual(0.5);
          windups.delete(e.id);
          attacks++;
        }
      }
    });
    expect(attacks).toBeGreaterThan(5);
  });

  it('champion: telegraphs >= 0.8 s, never 3 times the same, never 2 nets', () => {
    const g = game();
    const seen: string[] = [];
    for (let k = 0; k < 600; k++) seen.push(chooseBossAttack(g.w, (k * 7) % 12));
    for (let k = 2; k < seen.length; k++) {
      expect(seen[k] === seen[k - 1] && seen[k] === seen[k - 2]).toBe(false);
      expect(seen[k] === 'net' && seen[k - 1] === 'net').toBe(false);
    }
    expect(new Set(seen).size).toBe(3);
    for (const a of ['thrust', 'net', 'slam'] as const) expect(CFG.boss.weapons[a].hits[0].windup).toBeGreaterThanOrEqual(CFG.telegraph.minLead);
  });

  it('champion attacks hurt a player who stands still', () => {
    const g = game();
    startWave(g.w, 5);
    const kinds = new Set<string>();
    g.run(sec(40), () => { if (g.w.telegraph.active) kinds.add(g.w.telegraph.kind); });
    expect(kinds.size).toBeGreaterThanOrEqual(2);
    expect(g.w.player.hp).toBeLessThan(100);
  });

  it('an enemy that cannot get closer is put back at its gate after 5 s', () => {
    const g = game();
    const e = spawnEnemy(g.w, 'retiarius', 12.2, 0, 0)!;
    const pin = (): void => { if (e.x > 12.1) { e.x = 12.2; e.z = 0; e.action = 'stunned'; e.stun = 99; } };
    g.run(sec(4.5), pin);
    expect(e.x).toBeGreaterThan(12.1);
    g.run(sec(1), pin);
    expect(e.x).toBeCloseTo(12, 1);
    expect(e.stuck).toBeLessThan(1);
  });
});

describe('waves, upgrades and end of run', () => {
  it('has 4 growing waves with murmillos from wave 2, then the champion', () => {
    const count = (k: number, kind: string): number => WAVES[k].groups.reduce((s, gr) => s + gr.enemies.reduce((n, e) => n + (e.kind === kind ? e.count : 0), 0), 0);
    expect(count(0, 'murmillo')).toBe(0);
    for (const k of [1, 2, 3]) expect(count(k, 'murmillo')).toBeGreaterThan(0);
    expect(count(4, 'boss')).toBe(1);
  });

  it('heals, offers 3 different cards, then victory after the champion', () => {
    const g = game();
    g.w.god = true;
    for (let n = 1; n <= 5; n++) {
      expect(g.w.wave.index).toBe(n);
      if (n === 2) g.w.player.hp = 50;
      g.run(sec(150), () => { if (g.w.screen === 'play') for (const e of g.w.enemies) if (e.active) killEnemy(g.w, e); });
      if (n < 5) {
        expect(g.w.screen).toBe('upgrade');
        expect(new Set(g.w.upgrades.offered).size).toBe(3);
        if (n === 2) expect(g.w.player.hp).toBeGreaterThanOrEqual(85);
        pickUpgrade(g.w, 0);
      }
    }
    expect(g.w.screen).toBe('victory');
    expect(g.w.kills).toBe(WAVES.reduce((s, v) => s + v.groups.reduce((a, gr) => a + gr.enemies.reduce((n, e) => n + e.count, 0), 0), 0));
    expect(g.w.upgrades.taken.length).toBe(4);
  });

  it('offers depend only on the seed and the offer number', () => {
    const a = newWorld(5), b = newWorld(5);
    b.rng.sim.s = 1234;
    drawOffer(a); drawOffer(b);
    expect(a.upgrades.offered).toEqual(b.upgrades.offered);
  });

  it('standing still ends in defeat; replay resets everything with seed + 1', () => {
    const g = game(3);
    g.run(sec(240));
    expect(g.w.screen).toBe('defeat');
    g.i.confirm = true;
    g.run(1);
    expect(g.w.screen).toBe('play');
    expect(g.w.seed).toBe(4);
    expect([g.w.player.hp, g.w.score, g.w.wave.index, g.w.upgrades.taken.length]).toEqual([100, 0, 1, 0]);
    restartRun(g.w);
    expect(g.w.seed).toBe(5);
  });

  it('pause freezes the simulation', () => {
    const g = game();
    g.run(30);
    g.i.pause = true;
    g.run(1);
    const time = g.w.time;
    g.i.moveX = 1;
    g.run(60);
    expect(g.w.screen).toBe('pause');
    expect(g.w.time).toBe(time);
    expect(g.w.player.x).toBe(0);
  });

  it('is deterministic, and the bot finishes whole runs with no soft-lock', () => {
    const play = (seed: number): { w: World; log: string } => {
      const g = game(seed);
      for (let k = 0; k < sec(1500) && g.w.screen !== 'victory' && g.w.screen !== 'defeat'; k++) {
        if (g.w.screen === 'upgrade') pickUpgrade(g.w, 0);
        botIntent(g.w, g.i);
        stepWorld(g.w, g.i, STEP);
      }
      return { w: g.w, log: JSON.stringify(snapshot(g.w)) };
    };
    const results = [1, 2, 3, 4, 5, 6].map(play);
    process.stdout.write(results.map((r, k) => `seed ${k + 1}: ${r.w.screen} wave ${r.w.wave.index} hp ${Math.round(r.w.player.hp)} t ${Math.round(r.w.time)}s`).join('\n') + '\n');
    for (const r of results) expect(['victory', 'defeat']).toContain(r.w.screen);
    expect(play(1).log).toBe(results[0].log);
    for (const r of results) { // pacing target: a full winning run of 10 to 15 minutes
      expect(r.w.screen).toBe('victory');
      expect(r.w.time).toBeGreaterThan(600);
      expect(r.w.time).toBeLessThan(900);
    }
  }, 120_000);
});
