import { describe, expect, it } from 'vitest';
import { FixedLoop, MAX_FRAME, STEP } from '../../src/engine/loop';

describe('FixedLoop', () => {
  it('runs whole steps and passes the remainder to render', () => {
    let updates = 0, lastAlpha = -1;
    const loop = new FixedLoop({ update: () => { updates++; }, render: (a) => { lastAlpha = a; } });
    loop.advance(STEP * 2.5);
    expect(updates).toBe(2);
    expect(lastAlpha).toBeCloseTo(0.5, 5);
  });

  it('clamps a huge frame so the game never jumps', () => {
    let updates = 0;
    const loop = new FixedLoop({ update: () => { updates++; }, render: () => {} });
    loop.advance(5);
    expect(updates).toBe(Math.floor(MAX_FRAME / STEP + 1e-9));
  });

  it('gives the same result at 30 and 144 fps', () => {
    const run = (fps: number): number => {
      let x = 0;
      const loop = new FixedLoop({ update: (dt) => { x += dt; }, render: () => {} });
      for (let i = 0; i < fps * 2; i++) loop.advance(1 / fps);
      return x;
    };
    expect(run(30)).toBeCloseTo(run(144), 1);
  });
});
