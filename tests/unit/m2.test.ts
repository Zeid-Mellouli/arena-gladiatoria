import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/engine/loop';
import { CFG, WAVES } from '../../shared/sim/data';
import { newIntent, newWorld, startRun, startWave, stepWorld, type Enemy, type Intent, type World } from '../../shared/sim/world';
import { spawnEnemy } from '../../shared/sim/enemies';
import { damageEnemy, damagePlayer, shieldUp } from '../../shared/sim/combat';
import { crowdGain, stepCrowd } from '../../shared/sim/crowd';

const sec = (s: number): number => Math.round(s / STEP);

function game(): { w: World; i: Intent; run(n: number, f?: () => void): void } {
  const w = newWorld(1);
  startRun(w);
  const i = newIntent();
  return {
    w, i,
    run(n, f) {
      for (let k = 0; k < n; k++) {
        f?.();
        stepWorld(w, i, STEP);
        i.attack = i.dodge = i.special = false;
        w.fx.n = 0;
      }
    },
  };
}

/** One sword blow from the gladiator at the origin on a murmillo held at z = 1.5. */
function blow(heading: number, action: Enemy['action'] = 'walk'): { w: World; e: Enemy } {
  const g = game();
  const e = spawnEnemy(g.w, 'murmillo', 0, 1.5, 0)!;
  g.i.aimZ = 5;
  g.i.attack = true;
  g.run(20, () => { e.heading = heading; e.action = action; e.t = 0; e.x = 0; e.z = 1.5; e.cooldown = 99; });
  return { w: g.w, e };
}

describe('slower, readable combat', () => {
  it('moves are 25 % slower than M1 and every wind-up lasts at least 0.5 s', () => {
    expect(CFG.classes.sword.moveSpeed).toBeCloseTo(5 * 0.75, 2);
    expect(CFG.enemies.retiarius.speed).toBeCloseTo(5.4 * 0.75, 2);
    expect(CFG.enemies.murmillo.speed).toBeCloseTo(2.4 * 0.75, 2);
    expect(CFG.boss.speed).toBeCloseTo(3.2 * 0.75, 2);
    for (const k of ['retiarius', 'murmillo'] as const) expect(CFG.enemies[k].weapon.hits[0].windup).toBeGreaterThanOrEqual(CFG.telegraph.minWindup);
  });

  it('hit-stop freezes the simulation for 60 ms and keeps a press made meanwhile', () => {
    const g = game();
    const e = spawnEnemy(g.w, 'retiarius', 0, 5, 0)!;
    damageEnemy(g.w, e, 1, 0);
    expect(g.w.hitStop).toBeCloseTo(0.06, 5);
    g.i.moveX = 1;
    g.i.dodge = true;
    const time = g.w.time;
    g.run(4);
    expect(g.w.time).toBe(time);
    expect(g.w.player.x).toBe(0);
    g.run(1);
    expect(g.w.player.action).toBe('roll');
  });
});

describe('murmillo', () => {
  it('the raised shield cancels a frontal blow and pushes the gladiator back', () => {
    const { w, e } = blow(Math.PI); // facing the player
    expect(e.hp).toBe(CFG.enemies.murmillo.hp);
    expect(w.player.z).toBeLessThan(-0.3);
  });

  it('takes damage in the back (crowd bonus) and in front while recovering', () => {
    const back = blow(0);
    expect(back.e.hp).toBe(CFG.enemies.murmillo.hp - 12);
    expect(back.w.crowd.excitement).toBe(CFG.crowd.gain.hit + CFG.crowd.gain.backstab);
    const open = blow(Math.PI, 'recovery');
    expect(shieldUp(open.e)).toBe(false);
    expect(open.e.hp).toBe(CFG.enemies.murmillo.hp - 12);
  });

  it('is only interrupted by a finisher, the whirlwind or a perfect block', () => {
    const g = game();
    const e = spawnEnemy(g.w, 'murmillo', 0, 2, 0)!;
    damageEnemy(g.w, e, 5, 0, false);
    expect(e.action).toBe('walk');
    damageEnemy(g.w, e, 5, 0, true);
    expect(e.action).toBe('stunned');
  });

  it('announces its arc swing and hurts a player who stands in it', () => {
    const g = game();
    const e = spawnEnemy(g.w, 'murmillo', 0, 2, 0)!;
    let windup = 0;
    g.i.aimZ = 5;
    g.run(sec(3), () => { if (e.action === 'windup') windup++; });
    expect(windup * STEP).toBeGreaterThanOrEqual(CFG.enemies.murmillo.weapon.hits[0].windup - 2 * STEP);
    expect(g.w.player.hp).toBe(100 - CFG.enemies.murmillo.weapon.hits[0].damage);
  });
});

describe('parry and close dodge', () => {
  it('a block raised just in time costs nothing, staggers the attacker and pleases the crowd', () => {
    const g = game();
    const e = spawnEnemy(g.w, 'murmillo', 0, 2, 0)!;
    e.cooldown = 99;
    g.i.block = true; g.i.aimZ = 5;
    g.run(3);
    expect(damagePlayer(g.w, 16, 0, 2, true, 0, e)).toBe('parried');
    expect(g.w.player.stamina).toBe(100);
    expect(e.action).toBe('stunned');
    expect(g.w.crowd.excitement).toBe(CFG.crowd.gain.perfectBlock);
  });

  it('a roll through a blow is rewarded once', () => {
    const g = game();
    g.i.dodge = true;
    g.run(8);
    expect(damagePlayer(g.w, 10, 0, 2, true, 0)).toBe('ignored');
    damagePlayer(g.w, 10, 0, 2, true, 0);
    expect(g.w.crowd.excitement).toBe(CFG.crowd.gain.closeDodge);
  });
});

describe('crowd gauge', () => {
  it('drains after 5 s without a gain', () => {
    const g = game();
    crowdGain(g.w, 50);
    for (let k = 0; k < sec(CFG.crowd.idleDelay + 2); k++) stepCrowd(g.w, STEP);
    expect(g.w.crowd.excitement).toBeCloseTo(50 - 2 * CFG.crowd.idleDrainPerSec, 0);
  });

  it('full gauge: 10 s of favour with more damage and double score, then back to zero', () => {
    const g = game();
    crowdGain(g.w, 100);
    expect(g.w.crowd.favor).toBe(true);
    const e = spawnEnemy(g.w, 'retiarius', 0, 5, 0)!;
    damageEnemy(g.w, e, 10, 0);
    expect(e.hp).toBeCloseTo(40 - 13, 5);
    const score = g.w.score;
    crowdGain(g.w, 1);
    expect(g.w.score - score).toBe(2 * CFG.score.perCrowdPoint);
    for (let k = 0; k <= sec(CFG.crowd.favor.duration); k++) stepCrowd(g.w, STEP);
    expect([g.w.crowd.favor, g.w.crowd.excitement]).toEqual([false, 0]);
  });
});

describe('champion phase 2', () => {
  it('roars once at half health, is immune meanwhile, and 2 retiarii enter', () => {
    const g = game();
    g.w.god = true;
    startWave(g.w, WAVES.length);
    g.run(sec(CFG.waves.introDuration + 3));
    const boss = g.w.enemies.find((e) => e.active && e.kind === 'boss')!;
    damageEnemy(g.w, boss, boss.hpMax / 2, 0);
    expect([g.w.boss.phase, boss.action]).toEqual([2, 'roar']);
    const hp = boss.hp;
    damageEnemy(g.w, boss, 50, 0);
    expect(boss.hp).toBe(hp);
    g.run(10);
    expect(g.w.enemies.filter((e) => e.active && e.kind === 'retiarius')).toHaveLength(2);
    g.run(sec(CFG.boss.roarDuration));
    expect(boss.action).not.toBe('roar');
  });

  it('a net that lands is followed at once by a thrust', () => {
    const g = game();
    startWave(g.w, WAVES.length);
    g.run(sec(CFG.waves.introDuration + 3));
    const boss = g.w.enemies.find((e) => e.active && e.kind === 'boss')!;
    g.w.boss.phase = 2;
    g.w.telegraph.active = true;
    Object.assign(g.w.telegraph, { kind: 'disc', attack: 'net', x: g.w.player.x, z: g.w.player.z, t: 5, lead: 1 });
    boss.action = 'windup'; boss.attack = 'net';
    g.w.player.iframes = 0; g.w.hitStop = 0;
    g.run(1);
    expect(g.w.player.net).toBeGreaterThan(0);
    expect([boss.attack, g.w.telegraph.kind, g.w.telegraph.active]).toEqual(['thrust', 'band', true]);
  });
});
