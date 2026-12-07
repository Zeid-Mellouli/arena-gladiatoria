import { describe, expect, it } from 'vitest';
import { RECIPES, SWORD, SWORD_DEFAULT, crowdLoop, effect, reaction, swordVariant, type Sample, type SoundId, type SwordSound } from '../../src/audio/synth';
import { newWorld } from '../../shared/sim/world';
import { spawnEnemy } from '../../shared/sim/enemies';
import { damageEnemy } from '../../shared/sim/combat';
import { STORAGE_KEY, loadVolumes, saveVolumes } from '../../src/audio/volumes';
import { Sound } from '../../src/audio/sound';
import { CFG } from '../../shared/sim/data';

function peak(s: Sample): number {
  let m = 0;
  for (const ch of s.channels) for (const x of ch) m = Math.max(m, Math.abs(x));
  return m;
}

describe('generated sounds', () => {
  it('every event has samples that are audible, below full scale and end in silence', () => {
    for (const type of Object.keys(RECIPES) as SoundId[]) {
      for (let v = 0; v < RECIPES[type].variants; v++) {
        const s = effect(type, v);
        expect(peak(s), type).toBeCloseTo(RECIPES[type].peak, 3); // also fails on NaN
        const ch = s.channels[0];
        expect(Math.abs(ch[ch.length - 1]), type).toBeLessThan(1e-3);
      }
    }
  }, 30_000); // synthesizes every sound: over 5 s on a loaded machine

  it('variants of a clash differ', () => {
    expect(effect('block', 0).channels[0]).not.toEqual(effect('block', 1).channels[0]);
  });

  it('crowd loops and reactions are audible and below full scale', () => {
    for (const s of [crowdLoop('murmur', 3), crowdLoop('excited', 3), reaction('cheer'), reaction('ooh'), reaction('aww'), reaction('bigCheer')]) {
      expect(peak(s)).toBeGreaterThan(0.5);
      expect(peak(s)).toBeLessThanOrEqual(0.81);
    }
  });
});

/** Share of the spectral energy under `limit` Hz (plain DFT, 10 Hz steps are enough here). */
function shareBelow(s: Sample, limit: number): number {
  const x = s.channels[0];
  let low = 0, all = 0;
  for (let f = 10; f < 16000; f += 10) {
    const c = 2 * Math.cos(2 * Math.PI * f / s.rate);
    let a = 0, b = 0; // Goertzel
    for (let i = 0; i < x.length; i++) { const y = x[i] + c * a - b; b = a; a = y; }
    const power = a * a + b * b - c * a * b;
    all += power;
    if (f < limit) low += power;
  }
  return low / all;
}

describe('sword sounds', () => {
  it('has three different variants of each, the game playing the default one', () => {
    for (const id of Object.keys(SWORD) as SwordSound[]) {
      const takes = [1, 2, 3].map((v) => swordVariant(id, v));
      for (const t of takes) expect(peak(t), id).toBeGreaterThan(0.3);
      expect(takes[0].channels[0]).not.toEqual(takes[1].channels[0]);
      expect(takes[1].channels[0]).not.toEqual(takes[2].channels[0]);
      expect(effect(id, 0).channels[0]).toEqual(swordVariant(id, SWORD_DEFAULT[id]).channels[0]);
    }
  });

  it('swings in metal and air: nothing under 1 kHz, short ring', () => {
    for (let v = 1; v <= 3; v++) {
      const s = swordVariant('swing', v);
      expect(shareBelow(s, 1000), `variant ${v}`).toBeLessThan(0.005);
      expect(s.channels[0].length / s.rate).toBeLessThanOrEqual(0.45);
    }
  });

  it('flags a blow on a murmillo or the Champion as armored, not on a retiarius', () => {
    for (const [kind, armored] of [['retiarius', false], ['murmillo', true], ['boss', true]] as const) {
      const w = newWorld(1);
      const e = spawnEnemy(w, kind, 0, 3, 0)!;
      e.action = 'walk';
      w.fx.n = 0;
      damageEnemy(w, e, 1, 0);
      expect(w.fx.list[0], kind).toMatchObject({ type: 'hit', armored });
      const sound = new Sound();
      sound.play('hit', w.fx.list[0].armored);
      expect(sound.counts.hitArmor ?? 0).toBe(armored ? 1 : 0);
    }
  });

  it('draws the sword when a wave opens', () => {
    const sound = new Sound();
    sound.play('gong');
    expect(sound.counts.shing).toBe(1);
  });
});

describe('volume settings', () => {
  const defaults = CFG.audio.volumes;
  const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
  };

  it('are saved and read back, ignoring bad values', () => {
    const store = memory();
    expect(loadVolumes(defaults, store)).toEqual(defaults);
    saveVolumes({ master: 0.5, effects: 0, crowd: 1 }, store);
    expect(loadVolumes(defaults, store)).toEqual({ master: 0.5, effects: 0, crowd: 1 });
    store.setItem(STORAGE_KEY, '{"master":7,"effects":"x"}');
    expect(loadVolumes(defaults, store)).toEqual(defaults);
    store.setItem(STORAGE_KEY, 'not json');
    expect(loadVolumes(defaults, store)).toEqual(defaults);
  });

  it('survive a storage that throws, or none', () => {
    const broken = { getItem: (): string => { throw new Error('blocked'); }, setItem: (): void => { throw new Error('full'); } };
    expect(loadVolumes(defaults, broken)).toEqual(defaults);
    expect(() => saveVolumes(defaults, broken)).not.toThrow();
    expect(loadVolumes(defaults, null)).toEqual(defaults);
    const s = new Sound();
    s.setVolume('crowd', 2);
    expect(s.volumes.crowd).toBe(1);
    s.play('gong');
    expect(s.counts.gong).toBe(1);
  });
});
