import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/engine/loop';
import { newIntent, newWorld, startRun, stepWorld, type World } from '../../shared/sim/world';
import { bodyRadius, spawnEnemy } from '../../shared/sim/enemies';

/** Deepest overlap (m) among the living enemies. */
function overlap(w: World): number {
  let worst = 0;
  const live = w.enemies.filter((e) => e.active && e.action !== 'dead');
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      worst = Math.max(worst, bodyRadius(a) + bodyRadius(b) - Math.hypot(a.x - b.x, a.z - b.z));
    }
  }
  return worst;
}

describe('enemies never overlap', () => {
  for (const [name, x, z] of [['in the open', 3, 2], ['against the wall', 12.9, 0], ['on the player', 0, 0]] as const) {
    it(`pulls apart a stack of 8 ${name} and keeps them apart`, () => {
      const w = newWorld(1);
      startRun(w);
      w.god = true;
      for (let i = 0; i < 8; i++) spawnEnemy(w, i % 2 ? 'murmillo' : 'retiarius', x, z, 0);
      const intent = newIntent();
      let worst = 0;
      for (let k = 0; k < 900; k++) {
        stepWorld(w, intent, STEP);
        w.fx.n = 0;
        if (k >= 30) worst = Math.max(worst, overlap(w));
      }
      expect(worst).toBeLessThan(0.1);
    });
  }
});
