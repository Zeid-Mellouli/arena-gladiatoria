import { describe, expect, it } from 'vitest';
import { CFG } from '../../shared/sim/data';
import { FOE_CLIP, foeClip, type FoePose } from '../../src/view/foe-clips';

const out: FoePose = { clip: 'idle', time: 0 };

describe('enemy clips follow the simulation', () => {
  it('reaches the end of the wind-up exactly when the blow lands', () => {
    foeClip({ kind: 'retiarius', action: 'windup', t: CFG.enemies.retiarius.weapon.hits[0].windup, attack: '' }, 0, 0, false, out);
    expect(out).toEqual({ clip: 'attack', time: FOE_CLIP.activeStart });
  });
  it('lowers the murmillo shield exactly when it is vulnerable', () => {
    for (const action of ['recovery', 'stunned'] as const) {
      expect(foeClip({ kind: 'murmillo', action, t: 1, attack: '' }, 0, 0, false, out).clip).toBe('open');
    }
  });
  it('uses the champion clip of each attack and ends it with the recovery', () => {
    for (const attack of ['net', 'slam'] as const) {
      expect(foeClip({ kind: 'boss', action: 'windup', t: 0.1, attack }, 0, 0, false, out).clip).toBe(attack);
      foeClip({ kind: 'boss', action: 'recovery', t: CFG.boss.weapons[attack].hits[0].recovery, attack }, 0, 0, false, out);
      expect(out.time).toBeCloseTo(FOE_CLIP.end);
    }
  });
});
