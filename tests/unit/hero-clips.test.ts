import { describe, expect, it } from 'vitest';
import { CFG } from '../../shared/sim/data';
import { CLIP, heroClip, type ClipPose } from '../../src/view/hero-clips';

const out: ClipPose = { clip: 'idle', time: 0 };

describe('gladiator clip timing', () => {
  it('puts the clip marks on the simulation phases of all 3 hits', () => {
    CFG.classes.sword.weapon.hits.forEach((hit, i) => {
      const at = (t: number): number => heroClip({ action: 'attack', t, combo: i + 1 }, 0, 0, out).time;
      expect(at(0)).toBe(0);
      expect(at(hit.windup)).toBeCloseTo(CLIP.activeStart);
      expect(at(hit.windup + hit.active)).toBeCloseTo(CLIP.activeEnd);
      expect(at(hit.windup + hit.active + hit.recovery)).toBeCloseTo(CLIP.attack);
    });
  });

  it('plays the roll over its duration and recovery, holds block and whirlwind', () => {
    const total = CFG.classes.sword.roll.duration + CFG.classes.sword.roll.recovery;
    expect(heroClip({ action: 'roll', t: total / 2, combo: 0 }, 0, 0, out)).toEqual({ clip: 'roll', time: CLIP.roll / 2 });
    expect(heroClip({ action: 'block', t: 3, combo: 0 }, 0, 0, out)).toEqual({ clip: 'block', time: CLIP.block });
    expect(heroClip({ action: 'special', t: 0.2, combo: 0 }, 0, 0, out)).toEqual({ clip: 'attack', time: CLIP.activeEnd });
  });
});
