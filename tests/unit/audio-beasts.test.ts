import { describe, expect, it } from 'vitest';
import { effect, type BeastSound, type Sample, type SoundId } from '../../src/audio/synth';
import { Sound } from '../../src/audio/sound';

/** RMS of the loudest 100 ms: closer to what is heard than the peak. */
function loudest(s: Sample): number {
  const x = s.channels[0], n = Math.round(s.rate * 0.1);
  let best = 0;
  for (let a = 0; a + n <= x.length; a += n >> 2) {
    let sum = 0;
    for (let i = a; i < a + n; i++) sum += x[i] * x[i];
    best = Math.max(best, Math.sqrt(sum / n));
  }
  return best;
}

/** Share of the spectral energy between two frequencies (Goertzel, 10 Hz steps). */
function share(s: Sample, from: number, to: number): number {
  const x = s.channels[0];
  let band = 0, all = 0;
  for (let f = 20; f < 10000; f += 10) {
    const c = 2 * Math.cos(2 * Math.PI * f / s.rate);
    let a = 0, b = 0;
    for (let i = 0; i < x.length; i++) { const y = x[i] + c * a - b; b = a; a = y; }
    const power = a * a + b * b - c * a * b;
    all += power;
    if (f >= from && f < to) band += power;
  }
  return band / all;
}

const BEASTS: BeastSound[] = ['catGrowl', 'catRoar', 'catHurt', 'catDeath', 'trumpet', 'trumpetShort', 'elephantHurt', 'elephantDeath'];

describe('beast voices', () => {
  it('are loud enough, and not only in bass that small speakers lose', { timeout: 60_000 }, () => {
    for (const id of BEASTS) {
      const s = effect(id, 0);
      const row = [id, loudest(s).toFixed(3), share(s, 0, 200).toFixed(2), share(s, 200, 800).toFixed(2), share(s, 800, 2500).toFixed(2), share(s, 2500, 10000).toFixed(2)];
      if (process.env.LEVELS) process.stdout.write(`${row.join(' ')}\n`);
      expect(loudest(s), id).toBeGreaterThan(0.12);
      expect(share(s, 200, 10000), id).toBeGreaterThan(0.5);
    }
    if (process.env.LEVELS) for (const id of ['hit', 'kill', 'hurt', 'roar', 'gong', 'windup'] as SoundId[]) process.stdout.write(`ref ${id} ${loudest(effect(id, 0)).toFixed(3)}\n`);
  });

  it('the trumpet has none of the roar’s low end, the roar is longer than the growl', { timeout: 60_000 }, () => {
    expect(share(effect('trumpet', 0), 20, 300)).toBeLessThan(0.05);
    expect(share(effect('catRoar', 0), 20, 300)).toBeGreaterThan(0.15);
    expect(effect('catRoar', 0).channels[0].length).toBeGreaterThan(2 * effect('catGrowl', 0).channels[0].length);
  });

  it('lion and tiger share the cats’ voices, the elephant has its own', () => {
    const sound = new Sound();
    for (const kind of ['lion', 'tiger', 'elephant'] as const) {
      for (const cue of ['enter', 'windup', 'hurt', 'death'] as const) sound.beast(kind, cue);
    }
    expect(sound.counts).toEqual({ catRoar: 2, catGrowl: 2, catHurt: 2, catDeath: 2, trumpet: 1, trumpetShort: 1, elephantHurt: 1, elephantDeath: 1 });
  });
});
