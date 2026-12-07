import { describe, expect, it } from 'vitest';
import { AutoQuality, WARMUP, WINDOW } from '../../src/engine/autoquality';

/** Number of low-quality verdicts over `seconds` of frames of `dt` seconds. */
function run(q: AutoQuality, dt: number, seconds: number): number {
  let n = 0;
  for (let t = 0; t < seconds; t += dt) if (q.sample(dt)) n++;
  return n;
}

describe('automatic low quality', () => {
  it('keeps the full quality at 60 fps, and never changes its mind', () => {
    const q = new AutoQuality();
    expect(run(q, 1 / 60, WARMUP + WINDOW + 2)).toBe(0);
    expect(q.done).toBe(true);
    expect(run(q, 1 / 10, 30)).toBe(0);
  });

  it('asks once for the low quality under 45 fps', () => {
    expect(run(new AutoQuality(), 1 / 30, 60)).toBe(1);
  });

  it('ignores the warm-up and hidden-tab gaps', () => {
    const q = new AutoQuality();
    expect(run(q, 1 / 10, WARMUP)).toBe(0);
    for (let i = 0; i < 100; i++) expect(q.sample(1)).toBe(false);
    expect(run(q, 1 / 60, WINDOW + 1)).toBe(0);
  });
});
