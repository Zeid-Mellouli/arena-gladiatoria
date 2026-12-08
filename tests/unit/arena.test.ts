import { describe, expect, it } from 'vitest';
import { blow, eliminate, newMatch, ranking, stepMatch, type Match } from '../../shared/sim/arena';
import { CFG } from '../../shared/sim/data';
import { newIntent, newWorld, type Intent } from '../../shared/sim/state';
import { CLASS_IDS } from '../../shared/sim/weapons';

const DT = 1 / 60;
const HP = CFG.online.maxHp;
const five = () => CLASS_IDS.map((cls, slot) => ({ slot, cls }));

/** A duel, countdown over, the two face to face. */
function duel(a = 'sword' as const, b = 'sword' as const): Match {
  const m = newMatch(3, [{ slot: 0, cls: a }, { slot: 1, cls: b }]);
  m.countdown = 0;
  Object.assign(m.list[0].p, { x: 0, z: 0, heading: 0 });
  Object.assign(m.list[1].p, { x: 0, z: 1.4, heading: Math.PI });
  return m;
}
function orders(aimZ: number, over: Partial<Intent> = {}): Intent {
  return { ...newIntent(), aimX: 0, aimZ, ...over };
}
function run(m: Match, steps: number, a: Intent, b: Intent): void {
  for (let i = 0; i < steps; i++) stepMatch(m, [a, b], DT);
}
const hit = { damage: 10, knockback: 0, blockable: true, stun: 0, root: 0 };

describe('free-for-all arena', () => {
  it('spreads 5 gladiators from the seed', () => {
    const m = newMatch(9, five());
    expect(newMatch(9, five()).list).toEqual(m.list);
    expect(newMatch(10, five()).list).not.toEqual(m.list);
    for (const a of m.list) for (const b of m.list) if (a !== b) expect(Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z)).toBeGreaterThan(4);
  });

  it('gives the online health of the config, and leaves the solo one alone', () => {
    expect(CFG.online.maxHp).toBe(200);
    for (const g of newMatch(1, five()).list) expect([g.p.hp, g.p.hpMax]).toEqual([HP, HP]);
    expect(CFG.player.maxHp).toBe(100);
    const solo = newWorld(1).player;
    expect([solo.hp, solo.hpMax]).toEqual([100, 100]);
  });

  it('nobody moves during the countdown', () => {
    const m = newMatch(1, five());
    const x = m.list[0].p.x;
    stepMatch(m, [orders(0, { moveX: 1 })], DT);
    expect(m.list[0].p.x).toBe(x);
  });

  it('a swing hits the other gladiator once', () => {
    const m = duel();
    stepMatch(m, [orders(1.4, { attack: true }), orders(0)], DT);
    run(m, 20, orders(1.4), orders(0));
    expect(m.list[1].p.hp).toBe(HP - CFG.classes.sword.weapon.hits[0].damage);
    expect(m.list[0].p.hp).toBe(HP);
  });

  it('a raised guard takes the blow in stamina; a fresh one parries and staggers', () => {
    const m = duel();
    const [a, b] = m.list;
    run(m, 30, orders(1.4), orders(0, { block: true }));
    expect(blow(m, a, b, hit)).toBe(false);
    expect(b.p.hp).toBe(HP);
    expect(b.p.stamina).toBeLessThan(100);
    run(m, 30, orders(1.4), orders(0));
    run(m, 1, orders(1.4), orders(0, { block: true }));
    blow(m, a, b, hit);
    expect(a.p.action).toBe('stunned');
  });

  it('knockout: the last one standing wins, ranked by order of fall', () => {
    const m = newMatch(1, five());
    m.countdown = 0;
    const [a, b, c, d, e] = m.list;
    for (const [victim, by] of [[c, a], [a, b], [e, b], [d, b]]) { m.tick++; eliminate(m, victim, by); }
    expect(m.over).toBe(true);
    expect(ranking(m).map((g) => g.slot)).toEqual([b.slot, d.slot, e.slot, a.slot, c.slot]);
    expect(b.kills).toBe(3);
  });
});
