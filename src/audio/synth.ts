// THE sound file: every recipe of the game lives here (nowhere else). Listen to them on /sounds.html
// (npm run dev). To change which sword variant the game plays, edit SWORD_DEFAULT below.
//
// Procedural samples, computed in plain TypeScript (pure and seeded, so testable without a browser).
// Metal and bronze are modal synthesis (inharmonic decaying partials), the crowd is made of voices
// (buzzing source through vowel formants), whooshes are noise through a sweeping filter.
import type { FxType } from '../../shared/sim/state';

export const SFX_RATE = 44100;
export const CROWD_RATE = 22050;

export interface Sample { rate: number; channels: Float32Array[] }

type Rand = () => number; // 0..1

export function rand(seed: number): Rand {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const range = (r: Rand, a: number, b: number): number => a + r() * (b - a);
const buffer = (seconds: number, rate = SFX_RATE): Float32Array => new Float32Array(Math.round(seconds * rate));

type FilterKind = 'low' | 'high' | 'band';

/** RBJ biquad (band: unit gain at its centre). `set` retunes it and keeps its state. */
function biquad(kind: FilterKind, freq: number, q: number, rate: number): { run(x: number): number; set(f: number): void } {
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const set = (f: number): void => {
    const w = TAU * Math.min(f, rate * 0.45) / rate;
    const c = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
    b0 = (kind === 'low' ? (1 - c) / 2 : kind === 'high' ? (1 + c) / 2 : alpha) / a0;
    b1 = (kind === 'low' ? 1 - c : kind === 'high' ? -(1 + c) : 0) / a0;
    b2 = kind === 'band' ? -b0 : b0;
    a1 = -2 * c / a0;
    a2 = (1 - alpha) / a0;
  };
  set(freq);
  const run = (x: number): number => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
  return { run, set };
}

/** One decaying sine (a mode of a metal body), with a short attack ("bloom"). */
function partial(out: Float32Array, freq: number, amp: number, t60: number, r: Rand, at = 0, bloom = 0.0008): void {
  const start = Math.round(at * SFX_RATE);
  const k = Math.exp(-6.9 / (t60 * SFX_RATE));
  const up = Math.exp(-1 / (bloom * SFX_RATE));
  const step = TAU * freq / SFX_RATE;
  const phase = r() * TAU;
  let env = amp, rise = 1;
  for (let i = start; i < out.length && env > 1e-4; i++) {
    out[i] += Math.sin(phase + step * (i - start)) * env * (1 - rise);
    env *= k;
    rise *= up;
  }
}

interface NoiseShape {
  at?: number; dur: number; amp: number; kind: FilterKind; from: number; to?: number; q?: number;
  /** 'hit' decays at once, 'swell' rises and falls (peak at `peakAt`, 0..1). */
  env?: 'hit' | 'swell'; peakAt?: number;
}

function noise(out: Float32Array, r: Rand, o: NoiseShape, rate = SFX_RATE): void {
  const start = Math.round((o.at ?? 0) * rate);
  const n = Math.round(o.dur * rate);
  const to = o.to ?? o.from;
  const peakAt = o.peakAt ?? 0.5;
  const f = biquad(o.kind, o.from, o.q ?? 0.8, rate);
  for (let i = 0; i < n && start + i < out.length; i++) {
    const p = i / n;
    if (to !== o.from && i % 64 === 0) f.set(o.from * Math.pow(to / o.from, p));
    const env = o.env === 'swell'
      ? Math.pow(p < peakAt ? p / peakAt : (1 - p) / (1 - peakAt), 2)
      : Math.min(1, i / (0.0006 * rate)) * Math.exp(-6 * p) * Math.min(1, (n - i) / 200);
    out[start + i] += f.run(r() * 2 - 1) * env * o.amp;
  }
}

/** A body blow: a sine falling in pitch, saturated so small speakers still hear it. */
function thump(out: Float32Array, from: number, to: number, dur: number, amp: number, at = 0): void {
  const start = Math.round(at * SFX_RATE);
  const n = Math.round(dur * SFX_RATE);
  let phase = 0;
  for (let i = 0; i < n && start + i < out.length; i++) {
    phase += TAU * (to + (from - to) * Math.exp(-28 * i / SFX_RATE)) / SFX_RATE;
    const env = Math.min(1, i / 90) * Math.exp(-6 * i / n) * Math.min(1, (n - i) / 200);
    out[start + i] += Math.tanh(Math.sin(phase) * 2.2) * env * amp;
  }
}

// ---------------------------------------------------------------- voices

/** First three formants of a few vowels (Hz). */
const VOWELS = {
  a: [750, 1200, 2600], o: [500, 880, 2500], u: [340, 780, 2300],
  e: [500, 1750, 2550], i: [320, 2200, 2900], eh: [620, 1500, 2500],
} as const;
type Vowel = keyof typeof VOWELS;

interface Voice {
  at: number; dur: number; f0: number; f1: number; vowel: Vowel; amp: number;
  attack?: number; release?: number; breath?: number; rough?: number; wrap?: boolean; size?: number;
}

/** One human syllable, added to a mono or stereo target (pan 0 left .. 1 right). */
function voice(out: Float32Array[], r: Rand, v: Voice, pan: number, rate: number): void {
  const length = out[0].length;
  const start = Math.round(v.at * rate);
  const n = Math.round(v.dur * rate);
  const size = v.size ?? 1;
  const formants = VOWELS[v.vowel].map((hz, k) => biquad('band', hz * size * range(r, 0.93, 1.07), 5 + k * 3, rate));
  const attack = Math.max(1, (v.attack ?? 0.04) * rate);
  const release = Math.max(1, (v.release ?? 0.08) * rate);
  const breath = v.breath ?? 0.15;
  const vib = range(r, 4, 7), vibPhase = r() * TAU;
  const left = out.length > 1 ? Math.cos(pan * Math.PI / 2) : 1;
  const right = Math.sin(pan * Math.PI / 2);
  let phase = r(), jitter = 0;
  for (let i = 0; i < n; i++) {
    let j = start + i;
    if (j >= length) { if (!v.wrap) break; j %= length; }
    if (i % 32 === 0) jitter = (r() - 0.5) * (0.03 + (v.rough ?? 0));
    const f = (v.f0 + (v.f1 - v.f0) * i / n) * (1 + 0.015 * Math.sin(vibPhase + TAU * vib * i / rate) + jitter);
    phase += f / rate;
    if (phase >= 1) phase -= 1;
    const src = (1 - 2 * phase) + (r() * 2 - 1) * breath;
    const s = formants[0].run(src) + formants[1].run(src) * 0.6 + formants[2].run(src) * 0.22;
    const x = s * Math.min(1, i / attack, (n - i) / release) * v.amp;
    out[0][j] += x * left;
    if (out.length > 1) out[1][j] += x * right;
  }
}

interface Shout {
  count: number; spread: number; dur: [number, number]; f0: [number, number];
  /** Pitch at the end, as a ratio of the start. */
  glide: [number, number]; vowels: Vowel[]; attack: number; release: number; rough?: number;
}

function chorus(out: Float32Array[], r: Rand, s: Shout, rate: number): void {
  for (let k = 0; k < s.count; k++) {
    const f0 = range(r, s.f0[0], s.f0[1]);
    voice(out, r, {
      at: r() * r() * s.spread, dur: range(r, s.dur[0], s.dur[1]), f0, f1: f0 * range(r, s.glide[0], s.glide[1]),
      vowel: s.vowels[Math.floor(r() * s.vowels.length)], amp: range(r, 0.5, 1), attack: s.attack, release: s.release,
      breath: 0.35, rough: s.rough, size: range(r, 0.9, 1.15),
    }, r(), rate);
  }
}

/** Open-air tail: a few feedback echoes. On loops, two passes so the tail wraps around. */
function room(ch: Float32Array, rate: number, wet: number, wrap: boolean, shift: number): void {
  const dry = ch.slice();
  const n = ch.length;
  for (const [delay, gain] of [[0.043, 0.5], [0.071, 0.42], [0.113, 0.35]]) {
    const d = Math.round((delay + shift) * rate);
    const line = new Float32Array(n);
    for (let pass = wrap ? 0 : 1; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const j = i - d;
        line[i] = j >= 0 ? dry[j] + line[j] * gain : wrap ? dry[j + n] + line[j + n] * gain : 0;
      }
    }
    for (let i = 0; i < n; i++) ch[i] += line[i] * wet;
  }
}

function fadeOut(ch: Float32Array, rate: number, seconds: number): void {
  const n = Math.min(ch.length, Math.round(seconds * rate));
  for (let i = 0; i < n; i++) ch[ch.length - 1 - i] *= i / n;
}

function normalise(channels: Float32Array[], peak: number): void {
  let max = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) max = Math.max(max, Math.abs(ch[i]));
  if (max === 0) return;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= peak / max;
}

export type CrowdLayer = 'murmur' | 'excited';

/** Seamless stereo loop: many people chattering (murmur) or calling out (excited). */
export function crowdLoop(layer: CrowdLayer, seconds = 9, rate = CROWD_RATE): Sample {
  const r = rand(layer === 'murmur' ? 11 : 29);
  const out = [buffer(seconds, rate), buffer(seconds, rate)];
  const excited = layer === 'excited';
  const names: Vowel[] = excited ? ['a', 'e', 'eh', 'o'] : ['a', 'o', 'u', 'e', 'i', 'eh'];
  const people = excited ? 34 : 44;
  for (let p = 0; p < people; p++) {
    const female = r() < 0.4;
    const base = (female ? range(r, 180, 260) : range(r, 95, 160)) * (excited ? 1.55 : 1);
    const pan = r(), level = range(r, 0.25, 1);
    let t = r() * seconds;
    const end = t + seconds;
    while (t < end) {
      const dur = excited ? range(r, 0.25, 0.9) : range(r, 0.1, 0.28);
      const f0 = base * range(r, 0.85, 1.25);
      voice(out, r, {
        at: t % seconds, dur, f0, f1: f0 * range(r, 0.85, 1.15), vowel: names[Math.floor(r() * names.length)], amp: level,
        attack: excited ? 0.09 : 0.035, release: excited ? 0.2 : 0.06, breath: 0.3, wrap: true, size: female ? 1.12 : 1,
      }, pan, rate);
      // Phrases, then a breath.
      t += dur * 0.9 + (r() < 0.2 ? range(r, 0.3, excited ? 0.8 : 1.4) : range(r, 0, 0.08));
    }
  }
  out.forEach((ch, i) => room(ch, rate, 0.28, true, i * 0.007));
  normalise(out, excited ? 0.8 : 0.7);
  return { rate, channels: out };
}

export type Reaction = 'cheer' | 'bigCheer' | 'ooh' | 'aww';

/** What the stands shout at an event (with applause for the cheers). */
export function reaction(kind: Reaction, rate = CROWD_RATE): Sample {
  const r = rand(101 + kind.length);
  const seconds = kind === 'bigCheer' ? 3.8 : kind === 'cheer' ? 2.2 : kind === 'ooh' ? 1.3 : 1.9;
  const out = [buffer(seconds, rate), buffer(seconds, rate)];
  if (kind === 'cheer' || kind === 'bigCheer') {
    const big = kind === 'bigCheer';
    chorus(out, r, { count: big ? 90 : 46, spread: big ? 1.2 : 0.4, dur: big ? [1.4, 2.5] : [0.8, 1.7], f0: [170, 430], glide: [0.85, 1.25], vowels: ['a', 'a', 'e', 'eh'], attack: 0.18, release: 0.7, rough: 0.04 }, rate);
    for (let k = 0; k < (big ? 320 : 120); k++) {
      noise(out[r() < 0.5 ? 0 : 1], r, { at: range(r, 0.15, seconds - 0.4), dur: 0.03, amp: range(r, 1, 4), kind: 'band', from: range(r, 1100, 2600), q: 1.5 }, rate);
    }
  } else if (kind === 'ooh') {
    chorus(out, r, { count: 34, spread: 0.15, dur: [0.6, 1.1], f0: [130, 300], glide: [1.15, 1.4], vowels: ['o', 'u'], attack: 0.12, release: 0.35 }, rate);
  } else {
    chorus(out, r, { count: 40, spread: 0.3, dur: [0.9, 1.5], f0: [110, 250], glide: [0.65, 0.8], vowels: ['o', 'u'], attack: 0.2, release: 0.6 }, rate);
  }
  out.forEach((ch, i) => { room(ch, rate, 0.25, false, i * 0.007); fadeOut(ch, rate, 0.15); });
  normalise(out, 0.8);
  return { rate, channels: out };
}

// ---------------------------------------------------------------- metal, bronze, flesh, air

/** Two pieces of metal: a click of broadband noise and detuned inharmonic modes that beat. */
function clash(out: Float32Array, r: Rand, base: number, ratios: number[], ring: number, click: number, low: number): void {
  const tuned = base * range(r, 0.92, 1.09);
  ratios.forEach((ratio, i) => {
    const f = tuned * ratio * range(r, 0.97, 1.03);
    const amp = range(r, 0.45, 1) / (1 + i * 0.1);
    const t60 = ring * range(r, 0.6, 1.1) / (1 + i * 0.13);
    partial(out, f, amp * 0.32, t60, r);
    partial(out, f + range(r, 3, 14), amp * 0.21, t60 * 0.8, r);
  });
  noise(out, r, { dur: 0.045, amp: click, kind: 'high', from: 2500 });
  noise(out, r, { dur: 0.09, amp: click * 0.7, kind: 'band', from: range(r, 3500, 6000), q: 1.2 });
  if (low > 0) thump(out, 190, 85, 0.14, low);
}

/** A blade cutting the air: a narrow band of noise that rises then falls. */
function whoosh(out: Float32Array, r: Rand, at: number, dur: number, top: number, amp: number): void {
  const rise = dur * 0.55;
  noise(out, r, { at, dur: rise, amp, kind: 'band', from: top * 0.3, to: top, q: 2.2, env: 'swell', peakAt: 0.999 });
  noise(out, r, { at: at + rise, dur: dur - rise, amp, kind: 'band', from: top, to: top * 0.4, q: 2.2, env: 'swell', peakAt: 0.001 });
  noise(out, r, { at, dur, amp: amp * 0.18, kind: 'high', from: 3000, env: 'swell', peakAt: 0.55 });
}

// ---------------------------------------------------------------- sword (3 variants of each)

/**
 * The blade through the air: a narrow band of noise swept fast from 2 to 7 kHz. Everything under the
 * sweep is cut twice (nothing low, nothing wooden), then a very quiet two-partial ring (1 : 2.76).
 */
function blade(out: Float32Array, r: Rand, dur: number, q: number, base: number, ring: number, level: number): void {
  const n = Math.round(dur * SFX_RATE);
  const a = biquad('band', 2000, q, SFX_RATE), b = biquad('band', 2000, q, SFX_RATE);
  const cut = biquad('high', 1700, 0.7, SFX_RATE), cut2 = biquad('high', 1700, 0.7, SFX_RATE);
  for (let i = 0; i < n && i < out.length; i++) {
    const p = i / n;
    if (i % 32 === 0) { const f = 2000 * Math.pow(3.5, p); a.set(f); b.set(f); }
    const env = Math.pow(Math.sin(Math.PI * Math.pow(p, 0.85)), 2);
    out[i] += cut2.run(cut.run(b.run(a.run(r() * 2 - 1)))) * env * 3;
  }
  const f = base * range(r, 0.97, 1.03);
  partial(out, f, level, ring, r, dur * 0.35, 0.006);
  partial(out, f * 2.76, level * 0.6, ring * 0.8, r, dur * 0.35, 0.006);
}

/** The edge slicing: a burst of noise whose high-pass climbs fast. */
function slice(out: Float32Array, r: Rand, at: number, dur: number, from: number, to: number, amp: number): void {
  noise(out, r, { at, dur, amp, kind: 'high', from, to, q: 1.1 });
}

/** Sword into flesh: short low thud, bright metallic slice, very quiet ring. */
function flesh(out: Float32Array, r: Rand, low: number, cutDur: number, cutAmp: number, ring: number): void {
  thump(out, range(r, 150, 175), range(r, 58, 68), 0.1, low);
  slice(out, r, 0, cutDur, 2200, 8500, cutAmp);
  noise(out, r, { dur: cutDur * 0.7, amp: cutAmp * 0.6, kind: 'band', from: 3200, to: 6500, q: 3 });
  const f = range(r, 2900, 3300);
  partial(out, f, ring, 0.2, r, 0.005);
  partial(out, f * 2.76, ring * 0.6, 0.14, r, 0.005);
}

/** Sword on armor: the approved shield clang (same modes as `shield`), tuned higher and cut shorter. */
const PLATE = [1, 1.58, 2.24, 2.92, 3.81, 4.73, 6.12, 7.7, 9.9];

/** Unsheathing: the blade scrapes up the scabbard mouth, then rings free ("shing"). */
function unsheathe(out: Float32Array, r: Rand, scrape: number, base: number, ring: number): void {
  noise(out, r, { dur: scrape, amp: 1.1, kind: 'band', from: base * 1.1, to: base * 3, q: 5, env: 'swell', peakAt: 0.85 });
  noise(out, r, { dur: scrape, amp: 0.35, kind: 'high', from: 5000, env: 'swell', peakAt: 0.85 });
  [1, 2.76, 5.4].forEach((ratio, i) => {
    const f = base * ratio, amp = 0.16 / (1 + i);
    partial(out, f, amp, ring / (1 + i * 0.3), r, scrape * 0.8, 0.012);
    partial(out, f + range(r, 4, 9), amp * 0.7, ring * 0.8 / (1 + i * 0.3), r, scrape * 0.8, 0.012);
  });
}

export type SwordSound = 'swing' | 'hit' | 'hitArmor' | 'shing';

interface Take { name: string; dur: number; make(out: Float32Array, r: Rand): void }

/** The candidates, numbered 1 to 3 on the sound page. `hit` is the blow on flesh. */
export const SWORD: Record<SwordSound, readonly [Take, Take, Take]> = {
  swing: [
    { name: 'net, 115 ms', dur: 0.34, make: (o, r) => blade(o, r, 0.115, 6, 2350, 0.2, 0.022) },
    { name: 'vif, 80 ms', dur: 0.28, make: (o, r) => blade(o, r, 0.08, 5, 2800, 0.16, 0.018) },
    { name: 'ample, 150 ms, plus de tintement', dur: 0.42, make: (o, r) => blade(o, r, 0.15, 7, 2150, 0.25, 0.04) },
  ],
  hit: [
    { name: 'équilibré', dur: 0.3, make: (o, r) => flesh(o, r, 0.8, 0.09, 0.9, 0.04) },
    { name: 'plus tranchant', dur: 0.3, make: (o, r) => flesh(o, r, 0.5, 0.13, 1.3, 0.05) },
    { name: 'plus lourd', dur: 0.3, make: (o, r) => flesh(o, r, 1.25, 0.07, 0.65, 0.025) },
  ],
  hitArmor: [
    { name: 'bouclier court et clair', dur: 0.65, make: (o, r) => clash(o, r, 360, PLATE, 0.6, 0.75, 0.4) },
    { name: 'très clair, sec', dur: 0.5, make: (o, r) => clash(o, r, 480, PLATE, 0.42, 0.85, 0.25) },
    { name: 'grave, plus long', dur: 0.85, make: (o, r) => clash(o, r, 290, PLATE, 0.85, 0.65, 0.55) },
  ],
  shing: [
    { name: 'classique', dur: 1, make: (o, r) => unsheathe(o, r, 0.28, 2400, 0.8) },
    { name: 'rapide et aigu', dur: 0.8, make: (o, r) => unsheathe(o, r, 0.18, 3000, 0.65) },
    { name: 'lent, long tintement', dur: 1.4, make: (o, r) => unsheathe(o, r, 0.42, 1900, 1.2) },
  ],
};

/** Variant (1 to 3) played by the game. */
export const SWORD_DEFAULT: Record<SwordSound, 1 | 2 | 3> = { swing: 2, hit: 2, hitArmor: 1, shing: 2 };

const SWORD_PEAK: Record<SwordSound, number> = { swing: 0.36, hit: 0.8, hitArmor: 0.78, shing: 0.5 };

/** The recipe the game uses for a sword sound; `takes` random takes of its default variant. */
function sword(id: SwordSound, takes: number): Recipe {
  const t = SWORD[id][SWORD_DEFAULT[id] - 1];
  return { dur: t.dur, peak: SWORD_PEAK[id], variants: takes, make: t.make };
}

/** Bronze gong: low inharmonic modes in beating pairs, the upper ones blooming after the strike. */
function gong(out: Float32Array, r: Rand, base: number, ring: number): void {
  [1, 1.19, 1.51, 2.0, 2.44, 2.92, 3.47, 4.11, 4.87, 5.66, 6.72, 8.05, 9.4].forEach((ratio, i) => {
    const f = base * ratio * range(r, 0.99, 1.01);
    const a = 0.26 / (1 + i * 0.05);
    const t60 = ring / (1 + i * 0.1);
    const bloom = i < 3 ? 0.004 : 0.02 + i * 0.018;
    partial(out, f, a, t60, r, 0, bloom);
    partial(out, f + range(r, 0.8, 2.8), a * 0.75, t60 * 0.9, r, 0, bloom);
  });
  noise(out, r, { dur: 0.12, amp: 0.35, kind: 'band', from: 900, q: 0.7 });
  thump(out, base * 1.6, base, 0.25, 0.2);
}

/** Roman war horn: bright harmonics with a soft attack. */
function horn(out: Float32Array, at: number, freq: number, dur: number, amp: number): void {
  const start = Math.round(at * SFX_RATE);
  const n = Math.round(dur * SFX_RATE);
  const low = biquad('low', 1900, 0.9, SFX_RATE);
  let phase = 0;
  for (let i = 0; i < n && start + i < out.length; i++) {
    phase += freq * (1 + 0.006 * Math.sin(TAU * 5 * i / SFX_RATE)) / SFX_RATE;
    let s = 0;
    for (let h = 1; h <= 9; h++) s += Math.sin(TAU * phase * h) / Math.pow(h, 0.9);
    out[start + i] += low.run(s) * amp * Math.min(1, i / 2200, (n - i) / 6000);
  }
}

// ---------------------------------------------------------------- beasts

interface Throat {
  at?: number; dur: number;
  /** Pitch contour (Hz), evenly spread over the cry. */
  pitch: number[];
  /** Resonances of the head: frequency (Hz), Q, level. */
  formants: [number, number, number][];
  /** Rattle: rate (Hz) and depth (0..1) of the amplitude flutter. */
  flutter: [number, number];
  breath: number; jitter: number; drive: number; amp: number; attack: number; release: number;
}

/** An animal cry: an irregular sawtooth with breath, through resonances, rattled then saturated. */
function throat(out: Float32Array, r: Rand, t: Throat): void {
  const start = Math.round((t.at ?? 0) * SFX_RATE);
  const n = Math.round(t.dur * SFX_RATE);
  const tune = range(r, 0.95, 1.05);
  const formants = t.formants.map(([f, q, g]) => ({ f: biquad('band', f * range(r, 0.95, 1.05), q, SFX_RATE), g }));
  const body = new Float32Array(n);
  let phase = 0, rattle = r(), jitter = 0, rough = 1, max = 0;
  for (let i = 0; i < n; i++) {
    const x = (i / n) * (t.pitch.length - 1), k = Math.min(t.pitch.length - 2, Math.floor(x));
    // A new wobble every 8 ms: what keeps it from sounding like an organ.
    if (i % 353 === 0) { jitter = (r() - 0.5) * t.jitter; rough = 1 - r() * t.jitter; }
    const f = (t.pitch[k] + (t.pitch[k + 1] - t.pitch[k]) * (x - k)) * tune * (1 + jitter);
    phase = (phase + f / SFX_RATE) % 1;
    rattle = (rattle + t.flutter[0] * (1 + jitter) / SFX_RATE) % 1;
    const src = (1 - 2 * phase) * rough + (r() * 2 - 1) * t.breath;
    let s = 0;
    for (const m of formants) s += m.f.run(src) * m.g;
    body[i] = s * (1 - t.flutter[1] * (0.5 + 0.5 * Math.cos(TAU * rattle)));
    max = Math.max(max, Math.abs(body[i]));
  }
  const attack = t.attack * SFX_RATE, release = t.release * SFX_RATE;
  for (let i = 0; i < n && start + i < out.length; i++) {
    out[start + i] += Math.tanh((body[i] / (max || 1)) * t.drive) * Math.min(1, i / attack, (n - i) / release) * t.amp;
  }
}

/** A big cat's mouth and chest; `open` raises the resonances as the jaws open. */
const maw = (open: number): Throat['formants'] => [[230, 2, 0.35], [560 * open, 2.5, 1], [1150 * open, 3, 1], [2500, 2, 0.6]];
/** The trunk: a bright, brassy pipe. */
const TRUNK: Throat['formants'] = [[600, 3, 0.25], [1250, 4, 1], [2400, 4, 1], [3600, 4, 0.45]];

const BEASTS: Record<BeastSound, Recipe> = {
  // The warning before the blow: low, rattling, swelling. As long as the shortest wind-up.
  catGrowl: {
    dur: 0.8, peak: 0.8, variants: 3, make: (o, r) => {
      throat(o, r, { dur: 0.8, pitch: [78, 92, 118, 108], formants: maw(0.95), flutter: [27, 0.8], breath: 0.7, jitter: 0.25, drive: 3.6, amp: 1, attack: 0.3, release: 0.12 });
    },
  },
  // The entry: a long open roar, then two grunts.
  catRoar: {
    dur: 2.4, peak: 0.92, variants: 2, make: (o, r) => {
      throat(o, r, { dur: 1.55, pitch: [90, 175, 165, 135, 85], formants: maw(1.2), flutter: [34, 0.4], breath: 0.8, jitter: 0.22, drive: 3.5, amp: 1, attack: 0.18, release: 0.45 });
      throat(o, r, { at: 1.6, dur: 0.3, pitch: [120, 70], formants: maw(1), flutter: [30, 0.45], breath: 0.8, jitter: 0.25, drive: 2.8, amp: 0.65, attack: 0.04, release: 0.14 });
      throat(o, r, { at: 2.0, dur: 0.3, pitch: [105, 62], formants: maw(0.9), flutter: [30, 0.45], breath: 0.8, jitter: 0.25, drive: 2.4, amp: 0.45, attack: 0.04, release: 0.14 });
    },
  },
  catHurt: {
    dur: 0.32, peak: 0.5, variants: 4, make: (o, r) => {
      throat(o, r, { dur: 0.32, pitch: [190, 260, 130], formants: maw(1.35), flutter: [45, 0.5], breath: 0.9, jitter: 0.3, drive: 2.5, amp: 1, attack: 0.015, release: 0.14 });
    },
  },
  catDeath: {
    dur: 1.7, peak: 0.7, variants: 2, make: (o, r) => {
      throat(o, r, { dur: 1.7, pitch: [160, 130, 90, 62, 48], formants: maw(0.95), flutter: [19, 0.55], breath: 0.7, jitter: 0.2, drive: 2.2, amp: 1, attack: 0.05, release: 0.9 });
    },
  },
  trumpet: {
    dur: 1.5, peak: 0.8, variants: 2, make: (o, r) => {
      throat(o, r, { dur: 1.5, pitch: [330, 560, 640, 610, 650, 470], formants: TRUNK, flutter: [52, 0.5], breath: 0.25, jitter: 0.07, drive: 3.2, amp: 1, attack: 0.07, release: 0.35 });
      throat(o, r, { dur: 1.4, pitch: [166, 282, 322, 306, 300, 235], formants: TRUNK, flutter: [31, 0.5], breath: 0.5, jitter: 0.12, drive: 2, amp: 0.3, attack: 0.1, release: 0.4 });
    },
  },
  trumpetShort: {
    dur: 0.7, peak: 0.75, variants: 3, make: (o, r) => {
      throat(o, r, { dur: 0.7, pitch: [380, 520, 700], formants: TRUNK, flutter: [58, 0.55], breath: 0.3, jitter: 0.08, drive: 3, amp: 1, attack: 0.12, release: 0.1 });
    },
  },
  elephantHurt: {
    dur: 0.45, peak: 0.5, variants: 3, make: (o, r) => {
      throat(o, r, { dur: 0.45, pitch: [420, 360, 230], formants: TRUNK, flutter: [38, 0.6], breath: 0.5, jitter: 0.14, drive: 2, amp: 1, attack: 0.02, release: 0.2 });
    },
  },
  elephantDeath: {
    dur: 2.2, peak: 0.75, variants: 1, make: (o, r) => {
      throat(o, r, { dur: 1.7, pitch: [520, 380, 240, 150, 95], formants: [[240, 2, 0.8], [600, 3, 1], [1250, 4, 0.6], [2400, 5, 0.25]], flutter: [23, 0.55], breath: 0.5, jitter: 0.14, drive: 2.2, amp: 0.85, attack: 0.06, release: 0.7 });
      // The body falls on the sand.
      thump(o, 130, 38, 0.6, 0.9, 1.45);
      noise(o, r, { at: 1.45, dur: 0.7, amp: 0.7, kind: 'low', from: 900 });
    },
  },
};

interface Recipe { dur: number; peak: number; variants: number; make(out: Float32Array, r: Rand): void }

/** The beasts' voices: the big cats' (lion and tiger share them), then the elephant's. */
export type BeastSound =
  | 'catGrowl' | 'catRoar' | 'catHurt' | 'catDeath'
  | 'trumpet' | 'trumpetShort' | 'elephantHurt' | 'elephantDeath';

/** A game event, one of the two sounds derived from one, or a beast's voice (see sound.ts). */
export type SoundId = FxType | 'hitArmor' | 'shing' | BeastSound;

/** One recipe per sound. `peak` sets its loudness relative to the others. */
export const RECIPES: Record<SoundId, Recipe> = {
  ...BEASTS,
  swing: sword('swing', 5),
  hit: sword('hit', 5),           // sword on flesh
  hitArmor: sword('hitArmor', 5), // sword on a murmillo or on the Champion
  shing: sword('shing', 2),       // start of a wave
  kill: {
    dur: 0.85, peak: 0.9, variants: 3, make: (o, r) => {
      thump(o, 220, range(r, 42, 52), 0.42, 1);
      noise(o, r, { dur: 0.18, amp: 1.1, kind: 'low', from: 700 });
      // The body falls on the sand.
      thump(o, 130, 40, 0.28, 0.65, 0.3);
      noise(o, r, { at: 0.3, dur: 0.4, amp: 0.55, kind: 'low', from: 1100 });
    },
  },
  hurt: {
    dur: 0.45, peak: 0.85, variants: 4, make: (o, r) => {
      thump(o, 200, 55, 0.25, 0.9);
      noise(o, r, { dur: 0.1, amp: 0.8, kind: 'low', from: 800 });
      // A short grunt.
      const f = range(r, 125, 165);
      voice([o], r, { at: 0.03, dur: range(r, 0.2, 0.3), f0: f * 1.15, f1: f * 0.7, vowel: r() < 0.5 ? 'eh' : 'o', amp: 1.6, attack: 0.012, release: 0.12, rough: 0.07 }, 0.5, SFX_RATE);
    },
  },
  block: { dur: 0.9, peak: 0.72, variants: 6, make: (o, r) => clash(o, r, 620, [1, 1.47, 2.09, 2.56, 3.43, 4.17, 5.21, 6.37, 7.93, 9.61, 11.3], 0.85, 0.65, 0.35) },
  // The big scutum: lower plate modes and a heavier knock.
  shield: { dur: 1.4, peak: 0.8, variants: 5, make: (o, r) => clash(o, r, 235, [1, 1.58, 2.24, 2.92, 3.81, 4.73, 6.12, 7.7, 9.9], 1.5, 0.5, 0.7) },
  parry: {
    dur: 1.5, peak: 0.85, variants: 4, make: (o, r) => {
      clash(o, r, 1080, [1, 1.34, 1.83, 2.41, 3.07, 3.92, 4.88, 6.3], 1.4, 1, 0.2);
      noise(o, r, { at: 0.02, dur: 0.22, amp: 0.3, kind: 'band', from: 4500, to: 8500, q: 5, env: 'swell', peakAt: 0.2 }); // blades sliding
    },
  },
  dodge: { dur: 0.32, peak: 0.35, variants: 3, make: (o, r) => whoosh(o, r, 0, 0.3, range(r, 3800, 5200), 1) },
  roll: {
    dur: 0.5, peak: 0.5, variants: 4, make: (o, r) => {
      thump(o, 120, 55, 0.16, 0.5);
      noise(o, r, { dur: 0.42, amp: 0.8, kind: 'band', from: 900, to: 450, q: 0.6, env: 'swell', peakAt: 0.25 });
      for (let k = 0; k < 26; k++) noise(o, r, { at: range(r, 0.02, 0.4), dur: 0.012, amp: range(r, 0.1, 0.4), kind: 'band', from: range(r, 1200, 3500), q: 1.5 });
    },
  },
  special: {
    dur: 0.8, peak: 0.7, variants: 2, make: (o, r) => {
      whoosh(o, r, 0, 0.34, 1500, 1);
      whoosh(o, r, 0.18, 0.42, 2800, 0.9);
      for (const f of [1730, 2610, 3490]) partial(o, f * range(r, 0.97, 1.03), 0.035, 0.7, r, 0.1, 0.08);
    },
  },
  denied: {
    // Out of breath.
    dur: 0.25, peak: 0.3, variants: 3, make: (o, r) => {
      noise(o, r, { dur: 0.22, amp: 0.7, kind: 'band', from: 900, to: 500, q: 1, env: 'swell', peakAt: 0.2 });
      voice([o], r, { at: 0, dur: 0.16, f0: 115, f1: 90, vowel: 'u', amp: 0.7, breath: 0.8 }, 0.5, SFX_RATE);
    },
  },
  windup: {
    // Chains and gear tightening before a blow.
    dur: 0.5, peak: 0.24, variants: 4, make: (o, r) => {
      for (let k = 0; k < 14; k++) {
        const at = (k / 14) * 0.36 + r() * 0.025;
        for (let m = 0; m < 3; m++) partial(o, range(r, 1800, 6500), range(r, 0.05, 0.1) * (0.4 + k / 20), 0.05, r, at);
      }
      noise(o, r, { dur: 0.45, amp: 0.25, kind: 'band', from: 350, to: 900, q: 1.5, env: 'swell', peakAt: 0.8 });
    },
  },
  gong: { dur: 5, peak: 0.75, variants: 1, make: (o, r) => gong(o, r, 112, 6) },
  clear: { dur: 3, peak: 0.5, variants: 1, make: (o, r) => gong(o, r, 147, 3.5) },
  roar: {
    dur: 1.7, peak: 0.85, variants: 2, make: (o, r) => {
      for (const [f, vowel, amp] of [[82, 'a', 1.5], [123, 'o', 1], [61, 'o', 1.2]] as const) {
        voice([o], r, { at: r() * 0.04, dur: 1.5, f0: f * 1.25, f1: f * 0.75, vowel, amp, attack: 0.1, release: 0.5, breath: 0.9, rough: 0.22, size: 0.8 }, 0.5, SFX_RATE);
      }
      for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * 2.5);
    },
  },
  favor: { dur: 1.6, peak: 0.5, variants: 1, make: (o) => { horn(o, 0, 294, 0.22, 0.3); horn(o, 0.2, 392, 0.22, 0.3); horn(o, 0.4, 587, 1.1, 0.3); horn(o, 0.4, 392, 1.1, 0.2); } },
  victory: {
    dur: 3.2, peak: 0.6, variants: 1, make: (o) => {
      [294, 392, 494].forEach((f, i) => horn(o, i * 0.24, f, 0.26, 0.3));
      for (const f of [294, 392, 494, 587]) horn(o, 0.72, f, 2.3, 0.18);
    },
  },
  defeat: {
    dur: 4.5, peak: 0.7, variants: 1, make: (o, r) => {
      gong(o, r, 65, 5.5);
      horn(o, 0.25, 220, 0.8, 0.14);
      horn(o, 1.05, 185, 0.8, 0.14);
      horn(o, 1.85, 147, 2.2, 0.16);
    },
  },
};

function render(dur: number, peak: number, seed: number, make: Recipe['make']): Sample {
  const out = buffer(dur);
  make(out, rand(seed));
  fadeOut(out, SFX_RATE, Math.min(0.08, dur * 0.2));
  normalise([out], peak);
  return { rate: SFX_RATE, channels: [out] };
}

const seedOf = (id: SoundId, take: number): number => id.charCodeAt(0) * 977 + id.length * 131 + take * 7919;

export function effect(type: SoundId, take: number): Sample {
  const recipe = RECIPES[type];
  return render(recipe.dur, recipe.peak, seedOf(type, take), recipe.make);
}

/** One numbered candidate (1 to 3) of a sword sound, for the sound page. */
export function swordVariant(id: SwordSound, variant: number): Sample {
  const t = SWORD[id][variant - 1];
  return render(t.dur, SWORD_PEAK[id], seedOf(id, 0), t.make);
}

const REACTIONS: readonly Reaction[] = ['cheer', 'ooh', 'aww', 'bigCheer'];

/** Every sample of the game by key, in the order they are worth computing. */
export const SAMPLE_KEYS: readonly string[] = [
  ...(Object.keys(RECIPES) as SoundId[]).flatMap((t) => Array.from({ length: RECIPES[t].variants }, (_, v) => `${t}:${v}`)),
  'loop:murmur', ...REACTIONS.map((k) => `crowd:${k}`), 'loop:excited',
];

export function generate(key: string): Sample {
  const [group, name, variant] = key.split(':');
  if (group === 'try') return swordVariant(name as SwordSound, Number(variant));
  if (group === 'loop') return crowdLoop(name as CrowdLayer);
  if (group === 'crowd') return reaction(name as Reaction);
  return effect(group as SoundId, Number(name));
}
