// The bot plays full runs with each class. Skipped in the normal suite; to run it:
//   BALANCE=1 npx vitest run balance
import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/engine/loop';
import { newIntent, newWorld, pickUpgrade, startRun, stepWorld } from '../../shared/sim/world';
import { botIntent } from '../../shared/sim/bot';
import { CLASS_IDS, type ClassId } from '../../shared/sim/weapons';

const SEEDS = 8;

function play(cls: ClassId, seed: number): { won: boolean; over: boolean; time: number; wave: number; hp: number } {
  const w = newWorld(seed);
  startRun(w, cls);
  const i = newIntent();
  for (let k = 0; k < 1500 / STEP && w.screen !== 'victory' && w.screen !== 'defeat'; k++) {
    if (w.screen === 'upgrade') pickUpgrade(w, 0);
    botIntent(w, i);
    stepWorld(w, i, STEP);
    w.fx.n = 0;
  }
  return { won: w.screen === 'victory', over: w.screen === 'victory' || w.screen === 'defeat', time: w.time, wave: w.wave.index, hp: w.player.hp };
}

describe.runIf(process.env.BALANCE)('balance', () => {
  it('reports win rate and duration per class, with no soft-lock', () => {
    const rows = ['classe | victoires | durée moy. des victoires | vague moy. | PV moy. à la fin'];
    for (const cls of CLASS_IDS) {
      const runs = Array.from({ length: SEEDS }, (_, k) => play(cls, k + 1));
      for (const r of runs) expect(r.over).toBe(true);
      const won = runs.filter((r) => r.won);
      const mean = (list: number[]): number => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);
      rows.push(`${cls} | ${won.length}/${SEEDS} | ${(mean(won.map((r) => r.time)) / 60).toFixed(1)} min | ${mean(runs.map((r) => r.wave)).toFixed(1)} | ${mean(runs.map((r) => r.hp)).toFixed(0)}`);
    }
    process.stdout.write(`${rows.join('\n')}\n`);
  }, 600_000);
});
