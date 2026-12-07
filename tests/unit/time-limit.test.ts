import { describe, expect, it } from 'vitest';
import { newMatch, places, ranking, stepMatch, type Match } from '../../shared/sim/arena';
import { CFG } from '../../shared/sim/data';

const DT = 1 / 60;
const LIMIT = Math.round((CFG.online.countdown + CFG.online.matchSeconds) / DT);
const start = (): Match => newMatch(3, [{ slot: 0, cls: 'sword' }, { slot: 1, cls: 'spear' }, { slot: 2, cls: 'trident' }]);
const idleUntil = (m: Match, tick: number): void => { while (m.tick < tick) stepMatch(m, [], DT); };

describe('online time limit', () => {
  it('ends a fight where nobody attacks, as a shared first place', () => {
    const m = start();
    idleUntil(m, LIMIT - 1);
    expect(m.over).toBe(false);
    idleUntil(m, LIMIT);
    expect(m.over).toBe(true);
    expect(places(ranking(m))).toEqual([1, 1, 1]);
  });

  it('ranks survivors by health, then damage dealt, above the fallen', () => {
    const m = start();
    const [a, b, c] = m.list;
    a.p.hp = 20; a.dealt = 90;
    b.p.hp = 60;
    c.alive = false; c.outTick = 500; c.p.hp = 0; c.dealt = 200;
    idleUntil(m, LIMIT);
    expect(ranking(m).map((g) => g.slot)).toEqual([1, 0, 2]);
    expect(places(ranking(m))).toEqual([1, 2, 3]);
  });
});
