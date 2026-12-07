// Weapon classes: one proof per mechanic, and the class selection.
import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/engine/loop';
import { CFG } from '../../shared/sim/data';
import { newIntent, newWorld, openSelect, restartRun, startRun, stepWorld, toTitle, type Intent, type World } from '../../shared/sim/world';
import { spawnEnemy } from '../../shared/sim/enemies';
import { damagePlayer } from '../../shared/sim/combat';
import { CLASSES, CLASS_IDS, type ClassId } from '../../shared/sim/weapons';

const sec = (s: number): number => Math.round(s / STEP);

function game(cls: ClassId): { w: World; i: Intent; run(n: number, f?: () => void): void } {
  const w = newWorld(1);
  startRun(w, cls);
  const i = newIntent();
  i.aimZ = 5;
  return {
    w, i,
    run(n, f) {
      for (let k = 0; k < n; k++) {
        f?.();
        stepWorld(w, i, STEP);
        i.attack = i.dodge = i.special = i.confirm = i.pause = false;
        i.card = -1; i.nav = 0;
        w.fx.n = 0;
      }
    },
  };
}

/** One attack at a retiarius held at (x, z); returns the damage dealt. */
function strikeAt(cls: ClassId, x: number, z: number): number {
  const g = game(cls);
  const e = spawnEnemy(g.w, 'retiarius', x, z, 0)!;
  e.hp = e.hpMax = 500;
  g.i.attack = true;
  g.run(40, () => { e.x = x; e.z = z; e.action = 'stunned'; e.stun = 99; });
  return 500 - e.hp;
}

describe('class selection', () => {
  it('title opens the selection; digit, arrows and Enter choose; replay keeps the class', () => {
    const w = newWorld(1);
    const i = newIntent();
    const press = (set: () => void): void => { set(); stepWorld(w, i, STEP); i.confirm = i.pause = false; i.card = -1; i.nav = 0; };
    press(() => { i.confirm = true; });
    expect(w.screen).toBe('select');
    press(() => { i.pause = true; });
    expect(w.screen).toBe('title');
    openSelect(w);
    press(() => { i.nav = -1; });
    expect(w.selected).toBe(CLASS_IDS.length - 1);
    press(() => { i.nav = 1; });
    press(() => { i.nav = 1; });
    press(() => { i.confirm = true; });
    expect([w.screen, w.player.cls]).toEqual(['play', CLASS_IDS[1]]);
    restartRun(w);
    expect(w.player.cls).toBe(CLASS_IDS[1]);
    toTitle(w);
    openSelect(w);
    expect(w.selected).toBe(1);
    press(() => { i.card = 2; });
    expect(w.player.cls).toBe(CLASS_IDS[2]);
  });

  it('every class has its own ring colour, the sword keeps the blue', () => {
    expect(CLASSES.sword.ring).toBe('#4aa8ff');
    expect(new Set(CLASS_IDS.map((id) => CLASSES[id].ring)).size).toBe(CLASS_IDS.length);
  });
});

describe('spear', () => {
  it('thrusts farther than the sword, but narrowly', () => {
    expect(strikeAt('spear', 0, 3.2)).toBe(CLASSES.spear.weapon.hits[0].damage);
    expect(strikeAt('sword', 0, 3.2)).toBe(0);
    expect(strikeAt('spear', 1.3, 1.3)).toBe(0);
    expect(strikeAt('sword', 1.3, 1.3)).toBeGreaterThan(0);
  });

  it('charges through the enemies in its path, once each', () => {
    const g = game('spear');
    const e = spawnEnemy(g.w, 'retiarius', 0, 2, 0)!;
    e.hp = e.hpMax = 500;
    g.i.special = true;
    g.run(40, () => { e.x = 0; e.z = 2; });
    expect(e.hp).toBe(500 - CLASSES.spear.special.damage);
    expect(g.w.player.z).toBeCloseTo(CLASSES.spear.special.distance!, 0);
  });

  it('blocks a narrower front than the shield, at a higher price', () => {
    const g = game('spear');
    g.i.block = true;
    g.run(20);
    expect(damagePlayer(g.w, 10, 0, 2, true, 0)).toBe('blocked');
    expect(g.w.player.stamina).toBeCloseTo(CFG.stamina.max - 10 * CLASSES.spear.block.staminaPerDamage, 5);
    expect(damagePlayer(g.w, 10, 2, 1.2, true, 0)).toBe('hit'); // 59 degrees: inside the shield's arc only
  });
});

describe('warhammer', () => {
  it('stuns, even a murmillo, and costs stamina to swing', () => {
    const g = game('warhammer');
    const e = spawnEnemy(g.w, 'murmillo', 0, 1.6, 0)!;
    g.i.attack = true;
    g.run(sec(CLASSES.warhammer.weapon.hits[0].windup + 0.1), () => { e.heading = 0; e.x = 0; e.z = 1.6; e.cooldown = 99; });
    expect(e.action).toBe('stunned');
    expect(g.w.player.stamina).toBeLessThan(CFG.stamina.max);
  });

  it('cannot swing without the stamina', () => {
    const g = game('warhammer');
    g.w.player.stamina = 2;
    g.i.attack = true;
    g.run(1);
    expect(g.w.player.action).not.toBe('attack');
    expect(g.w.player.denied).toBeGreaterThan(0);
  });

  it('its quake stuns everything around it', () => {
    const g = game('warhammer');
    const e = spawnEnemy(g.w, 'retiarius', 0, -3, 0)!;
    e.hp = e.hpMax = 500;
    g.i.special = true;
    g.run(sec(CLASSES.warhammer.special.duration), () => { if (e.action !== 'stunned') { e.x = 0; e.z = -3; } });
    expect(e.hp).toBe(500 - CLASSES.warhammer.special.damage);
    expect([e.action, e.stun]).toEqual(['stunned', CLASSES.warhammer.special.stun]);
  });
});

describe('greataxe', () => {
  it('sweeps a wider arc than the sword', () => {
    expect(strikeAt('greataxe', 1.8, 0.4)).toBe(CLASSES.greataxe.weapon.hits[0].damage); // 77 degrees off
    expect(strikeAt('sword', 1.8, 0.4)).toBe(0);
  });

  it('spins twice with its special', () => {
    const g = game('greataxe');
    const e = spawnEnemy(g.w, 'retiarius', 0, -2, 0)!;
    e.hp = e.hpMax = 500;
    g.i.special = true;
    g.run(70, () => { e.x = 0; e.z = -2; });
    expect(e.hp).toBe(500 - 2 * CLASSES.greataxe.special.damage);
  });
});

describe('trident and net', () => {
  it('the net roots what it lands on, away from the gladiator, for a while', () => {
    const g = game('trident');
    const e = spawnEnemy(g.w, 'retiarius', 0, 4.5, 0)!;
    g.i.aimZ = 4.5;
    g.i.special = true;
    g.run(sec(CLASSES.trident.special.duration));
    expect(e.hp).toBe(CFG.enemies.retiarius.hp - CLASSES.trident.special.damage);
    expect(e.root).toBeGreaterThan(2);
    const at = [e.x, e.z];
    g.run(sec(1));
    expect([e.x, e.z]).toEqual(at);
    g.run(sec(3));
    expect(e.root).toBe(0);
    expect(Math.hypot(e.x - at[0], e.z - at[1])).toBeGreaterThan(0.2);
  });
});
