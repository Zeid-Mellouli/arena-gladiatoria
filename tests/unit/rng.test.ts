import { describe, expect, it } from 'vitest';
import {
  FX_KEY, UPGRADES_KEY, deriveSeed, makeRng, newStream, newStreams, rngFloat, rngInt, rngRange,
  seedStream, seedStreams, seedUpgradeOffer, type RngStream, type RngStreams,
} from '../../shared/sim/rng';

// Frozen copy of the template's makeRng (src/engine/hook.ts before M0-16). hook.ts reads
// `location` when imported, so Node cannot load it; this copy is the reference sequence.
function legacyMakeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// MurmurHash3 fmix32 written with BigInt, independent of the Math.imul version under test.
function fmix32Big(x: number): number {
  const M = 0xffffffffn;
  let h = BigInt(x >>> 0);
  h ^= h >> 16n;
  h = (h * 0x85ebca6bn) & M;
  h ^= h >> 13n;
  h = (h * 0xc2b2ae35n) & M;
  h ^= h >> 16n;
  return Number(h);
}

const SEEDS = [1, 42, 0, 7, 123456789, 0xffffffff, -7, 2.9];

function draws(r: RngStream, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(rngFloat(r));
  return out;
}

function burn(r: RngStream, n: number): void {
  for (let i = 0; i < n; i++) rngFloat(r);
}

function snapshot(st: RngStreams): [number, number, number] {
  return [st.sim.s, st.fx.s, st.upgrades.s];
}

describe('makeRng (template sequence)', () => {
  it('gives the values of the template makeRng read from hook.ts on 2026-12-02', () => {
    const r = makeRng(1);
    const first = [r(), r(), r(), r(), r()];
    expect(first).toEqual([
      0.6270739405881613, 0.002735721180215478, 0.5274470399599522, 0.9810509674716741, 0.9683778982143849,
    ]);
    let last = 0;
    for (let i = 5; i < 1000; i++) last = r();
    expect(last).toBe(0.12366653862409294);
    expect(makeRng(42)()).toBe(0.6011037519201636);
    expect(makeRng(0xffffffff)()).toBe(0.8964226141106337);
  });

  it('matches the old makeRng exactly over 1000 draws, for every seed', () => {
    for (const seed of SEEDS) {
      const now = makeRng(seed);
      const old = legacyMakeRng(seed);
      for (let i = 0; i < 1000; i++) expect(now()).toBe(old());
    }
  });

  it('rng.sim follows makeRng(seed): the gameplay stream keeps the template sequence', () => {
    for (const seed of SEEDS) {
      const st = newStreams(seed);
      const old = legacyMakeRng(seed);
      for (let i = 0; i < 1000; i++) expect(rngFloat(st.sim)).toBe(old());
    }
  });
});

describe('streams: same seed, same sequence', () => {
  it('two streams with the same seed give the same 1000 draws', () => {
    for (const seed of SEEDS) {
      expect(draws(newStream(seed), 1000)).toEqual(draws(newStream(seed), 1000));
    }
  });

  it('reseeding in place replays the sequence from the start', () => {
    const r = newStream(5);
    const a = draws(r, 200);
    seedStream(r, 5);
    expect(draws(r, 200)).toEqual(a);
  });

  it('seedStreams resets all three streams in place to the state of newStreams', () => {
    const st = newStreams(9);
    const fresh = snapshot(st);
    burn(st.sim, 10); burn(st.fx, 20); burn(st.upgrades, 30);
    seedStreams(st, 9);
    expect(snapshot(st)).toEqual(fresh);
  });

  it('seeds sim with the seed, fx with deriveSeed(seed, 1), upgrades with offer 0', () => {
    const st = newStreams(1);
    expect(st.sim.s).toBe(1);
    expect(st.fx.s).toBe(deriveSeed(1, FX_KEY));
    expect(FX_KEY).toBe(1);
    expect(st.upgrades.s).toBe(deriveSeed(1, UPGRADES_KEY));
    expect(UPGRADES_KEY).toBe(100);
  });

  it('a different seed gives a different sequence', () => {
    expect(draws(newStream(1), 16)).not.toEqual(draws(newStream(2), 16));
    const a = newStreams(1), b = newStreams(2);
    expect(draws(a.fx, 16)).not.toEqual(draws(b.fx, 16));
    expect(draws(a.upgrades, 16)).not.toEqual(draws(b.upgrades, 16));
  });
});

describe('streams: the three are independent', () => {
  it('1000 draws on fx change neither sim nor upgrades', () => {
    const a = newStreams(3), b = newStreams(3);
    burn(a.fx, 1000);
    expect(draws(a.sim, 100)).toEqual(draws(b.sim, 100));
    expect(draws(a.upgrades, 100)).toEqual(draws(b.upgrades, 100));
  });

  it('1000 draws on sim change neither fx nor upgrades', () => {
    const a = newStreams(3), b = newStreams(3);
    burn(a.sim, 1000);
    expect(draws(a.fx, 100)).toEqual(draws(b.fx, 100));
    expect(draws(a.upgrades, 100)).toEqual(draws(b.upgrades, 100));
  });

  it('1000 draws on upgrades change neither sim nor fx', () => {
    const a = newStreams(3), b = newStreams(3);
    burn(a.upgrades, 1000);
    expect(draws(a.sim, 100)).toEqual(draws(b.sim, 100));
    expect(draws(a.fx, 100)).toEqual(draws(b.fx, 100));
  });

  it('the three streams of one seed give three different sequences', () => {
    for (const seed of SEEDS) {
      const st = newStreams(seed);
      const sim = draws(st.sim, 16), fx = draws(st.fx, 16), up = draws(st.upgrades, 16);
      expect(fx).not.toEqual(sim);
      expect(up).not.toEqual(sim);
      expect(up).not.toEqual(fx);
    }
  });

  it('offer k depends only on the seed and k, not on earlier draws in any stream', () => {
    const quiet = newStreams(11), busy = newStreams(11);
    burn(busy.sim, 3000); burn(busy.fx, 777); burn(busy.upgrades, 55);
    for (let k = 0; k < 4; k++) {
      seedUpgradeOffer(quiet, 11, k);
      seedUpgradeOffer(busy, 11, k);
      expect(quiet.upgrades.s).toBe(deriveSeed(11, 100 + k));
      expect(draws(busy.upgrades, 8)).toEqual(draws(quiet.upgrades, 8));
    }
  });

  it('reseeding an offer leaves sim and fx untouched, and offers 0 to 3 differ', () => {
    const st = newStreams(11);
    burn(st.sim, 17); burn(st.fx, 23);
    const [sim, fx] = snapshot(st);
    const offers: number[][] = [];
    for (let k = 0; k < 4; k++) {
      seedUpgradeOffer(st, 11, k);
      offers.push(draws(st.upgrades, 8));
      expect(st.sim.s).toBe(sim);
      expect(st.fx.s).toBe(fx);
    }
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(offers[i]).not.toEqual(offers[j]);
  });
});

describe('deriveSeed', () => {
  it('is stable: fixed values for fixed inputs', () => {
    expect(deriveSeed(0, 0)).toBe(0);
    expect(deriveSeed(1, 0)).toBe(0x514e28b7); // published MurmurHash3 fmix32(1)
    expect(deriveSeed(1, 1)).toBe(920564995);
    expect(deriveSeed(1, 100)).toBe(2052474094);
    expect(deriveSeed(1, 101)).toBe(3169372230);
    expect(deriveSeed(1, 102)).toBe(3437748341);
    expect(deriveSeed(1, 103)).toBe(2082448263);
    expect(deriveSeed(42, 1)).toBe(3856264912);
    expect(deriveSeed(42, 100)).toBe(2058751654);
    expect(deriveSeed(4294967295, 100)).toBe(1209649461);
  });

  it('follows TECH §2: fmix32((seed ^ imul(k, 0x9e3779b9)) >>> 0)', () => {
    for (const seed of SEEDS) {
      for (let k = 0; k < 200; k++) {
        const mixed = Number((BigInt(seed >>> 0) ^ ((BigInt(k) * 0x9e3779b9n) & 0xffffffffn)));
        expect(deriveSeed(seed, k)).toBe(fmix32Big(mixed));
      }
    }
  });

  it('returns a uint32, the same on every call, and distinct keys give distinct seeds', () => {
    for (const seed of SEEDS) {
      const seen = new Set<number>();
      for (let k = 0; k < 200; k++) {
        const d = deriveSeed(seed, k);
        expect(Number.isInteger(d) && d >= 0 && d <= 0xffffffff).toBe(true);
        expect(deriveSeed(seed, k)).toBe(d);
        seen.add(d);
      }
      expect(seen.size).toBe(200);
    }
  });
});

describe('bounds', () => {
  it('rngFloat stays in [0, 1) over 100 000 draws, with a mean near 0.5', () => {
    const r = newStream(1234);
    let min = 1, max = 0, sum = 0;
    for (let i = 0; i < 100_000; i++) {
      const f = rngFloat(r);
      if (f < min) min = f;
      if (f > max) max = f;
      sum += f;
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThan(1);
    expect(sum / 100_000).toBeGreaterThan(0.49);
    expect(sum / 100_000).toBeLessThan(0.51);
  });

  it('rngInt(n) gives integers in [0, n) and reaches every value', () => {
    const r = newStream(99);
    for (const n of [1, 2, 3, 7, 10]) {
      const hits = new Array<number>(n).fill(0);
      for (let i = 0; i < 5000; i++) {
        const v = rngInt(r, n);
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(n);
        hits[v]++;
      }
      for (const h of hits) expect(h).toBeGreaterThan(0);
    }
  });

  it('rngInt with n < 1 or a fractional n stays in range', () => {
    const r = newStream(5);
    for (let i = 0; i < 200; i++) {
      expect(rngInt(r, 0)).toBe(0);
      expect(rngInt(r, -3)).toBe(0);
      expect(rngInt(r, Number.NaN)).toBe(0);
      const v = rngInt(r, 2.5);
      expect(v === 0 || v === 1).toBe(true);
    }
  });

  it('rngRange(a, b) stays in [a, b), (b, a] when reversed, and a when a = b', () => {
    const r = newStream(77);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 20_000; i++) {
      const v = rngRange(r, -2, 3);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThan(3);
      lo = Math.min(lo, v); hi = Math.max(hi, v);
      const w = rngRange(r, 3, -2);
      expect(w).toBeGreaterThan(-2);
      expect(w).toBeLessThanOrEqual(3);
      expect(rngRange(r, 5, 5)).toBe(5);
    }
    expect(lo).toBeLessThan(-1.9);
    expect(hi).toBeGreaterThan(2.9);
  });

  it('rngInt and rngRange advance the stream by exactly one step, like rngFloat', () => {
    const a = newStream(8), b = newStream(8), c = newStream(8);
    for (let i = 0; i < 100; i++) {
      const f = rngFloat(a);
      expect(rngInt(b, 1 + (i % 9))).toBe(Math.floor(f * (1 + (i % 9))));
      expect(rngRange(c, -1, 4)).toBe(-1 + 5 * f);
      rngInt(b, 0); rngFloat(a); rngFloat(c);
    }
    expect(b.s).toBe(a.s);
    expect(c.s).toBe(a.s);
  });
});

describe('no allocation per draw', () => {
  it('a draw only rewrites the uint32 state of the same object', () => {
    const st = newStreams(21);
    const { sim, fx, upgrades } = st;
    for (let i = 0; i < 10_000; i++) {
      rngFloat(sim); rngInt(fx, 6); rngRange(upgrades, 0, 1);
    }
    seedStreams(st, 22);
    seedUpgradeOffer(st, 22, 3);
    expect(st.sim).toBe(sim);
    expect(st.fx).toBe(fx);
    expect(st.upgrades).toBe(upgrades);
    for (const r of [sim, fx, upgrades]) {
      expect(Object.keys(r)).toEqual(['s']);
      expect(Number.isInteger(r.s) && r.s >= 0 && r.s <= 0xffffffff).toBe(true);
    }
  });

  it('the draw and seeding functions contain no allocating construct', () => {
    const hot = [rngFloat, rngRange, rngInt, deriveSeed, seedStream, seedStreams, seedUpgradeOffer];
    for (const fn of hot) {
      const src = fn.toString();
      const body = src.slice(src.indexOf('{') + 1, src.lastIndexOf('}'));
      expect(body, fn.name).not.toMatch(/\bnew\b|=>|\[|\{\s*[\w$]+\s*:|\bfunction\b|`|\.\.\./);
    }
  });
});
