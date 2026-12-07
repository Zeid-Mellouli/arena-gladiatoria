// Seeded random streams for the rules (TECH §2, point 3). Pure module: no rendering
// library, no browser API, no global random source, so Vitest runs it in Node.
//
// A stream is plain data { s } (the uint32 state of a mulberry32 generator). Every
// draw is a function on that state: it allocates nothing, and a world resets its
// streams in place to replay a seed.
//
// The world owns 3 streams so that one kind of draw never shifts another:
//   sim       gameplay only (AI, waves, boss). Seeded with the game seed itself,
//             so it gives the same sequence as the template's makeRng(seed).
//   fx        visual effects and sound variations. Seed: deriveSeed(seed, FX_KEY).
//   upgrades  upgrade offers only. Reseeded to deriveSeed(seed, UPGRADES_KEY + k)
//             before offer k (seedUpgradeOffer), so an offer depends only on the
//             seed, the offer number and the eligible upgrades.

/** One mulberry32 generator. `s` is its uint32 state; copy it to take a snapshot. */
export interface RngStream {
  s: number;
}

/** The 3 streams of a world. The objects are kept; only their state changes. */
export interface RngStreams {
  readonly sim: RngStream;
  readonly fx: RngStream;
  readonly upgrades: RngStream;
}

/** deriveSeed key of the fx stream. */
export const FX_KEY = 1;
/** deriveSeed key of upgrade offer 0; offer k uses UPGRADES_KEY + k. */
export const UPGRADES_KEY = 100;

const WEYL = 0x6d2b79f5;
const TO_UNIT = 1 / 4294967296;

/** Sets a stream to the start of the sequence of `seed` (taken modulo 2^32). */
export function seedStream(r: RngStream, seed: number): void {
  r.s = seed >>> 0;
}

/** Creates a stream. Call it when the world is built, never inside a step. */
export function newStream(seed = 0): RngStream {
  const r: RngStream = { s: 0 };
  seedStream(r, seed);
  return r;
}

/**
 * Seeds the 3 streams of a world from the game seed, in place:
 * sim = seed, fx = deriveSeed(seed, FX_KEY), upgrades = offer 0.
 */
export function seedStreams(out: RngStreams, seed: number): void {
  seedStream(out.sim, seed);
  seedStream(out.fx, deriveSeed(seed, FX_KEY));
  seedUpgradeOffer(out, seed, 0);
}

/** Creates the 3 streams of a world. Call it once, in newWorld. */
export function newStreams(seed: number): RngStreams {
  const out: RngStreams = { sim: { s: 0 }, fx: { s: 0 }, upgrades: { s: 0 } };
  seedStreams(out, seed);
  return out;
}

/** Reseeds rng.upgrades before upgrade offer k (k = 0 for the offer after wave 1). */
export function seedUpgradeOffer(out: RngStreams, seed: number, k: number): void {
  seedStream(out.upgrades, deriveSeed(seed, UPGRADES_KEY + k));
}

/**
 * Derives an independent uint32 seed from a game seed and a key: MurmurHash3's
 * fmix32 finalizer applied to (seed ^ k * 0x9e3779b9) >>> 0.
 */
export function deriveSeed(seed: number, k: number): number {
  let h = (seed ^ Math.imul(k, 0x9e3779b9)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Next number in [0, 1). Advances the stream by exactly one step. */
export function rngFloat(r: RngStream): number {
  const a = (r.s + WEYL) >>> 0;
  r.s = a;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) * TO_UNIT;
}

/** Number in [a, b) (in (b, a] if b < a; a if a = b). One step. */
export function rngRange(r: RngStream, a: number, b: number): number {
  return a + (b - a) * rngFloat(r);
}

/**
 * Integer in [0, n) for an integer n >= 1 (a fractional n is floored; n < 1 gives 0).
 * Always one step, whatever n, so the number of draws never depends on the value of n.
 */
export function rngInt(r: RngStream, n: number): number {
  const f = rngFloat(r);
  if (!(n >= 1)) return 0;
  return Math.floor(f * Math.floor(n));
}

/**
 * Closure form, same sequence as the template's makeRng(seed) (and as rng.sim).
 * Reserved for the view (decor placement); the rules use the world's streams.
 * Allocates once when created, nothing per draw.
 */
export function makeRng(seed: number): () => number {
  const r = newStream(seed);
  return () => rngFloat(r);
}
