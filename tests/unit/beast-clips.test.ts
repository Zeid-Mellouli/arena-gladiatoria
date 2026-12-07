import { describe, expect, it } from 'vitest';
import { beastClip, type BeastPose } from '../../src/view/beast-clips';
import type { BeastView } from '../../shared/net/protocol';

const durations = { idle: 2, walk: 0.6, attack: 2.05, hurt: 0.35, death: 1.2 };
const lion = (action: BeastView['action'], t: number): BeastView =>
  ({ kind: 'lion', gate: 0, x: 0, z: 0, heading: 0, hp: 1, hpMax: 1, action, t, flash: 0, telegraph: null });
const pose = (action: BeastView['action'], t: number, hurt = -1): BeastPose =>
  beastClip(lion(action, t), 0, 0.5, 3, hurt, durations, { clip: 'idle', time: 0 });

describe('beast clips', () => {
  it('lays wind-up, strike and recovery end to end on the attack clip', () => {
    expect(pose('windup', 0.4)).toEqual({ clip: 'attack', time: 0.4 });
    expect(pose('attack', 0.1).time).toBeCloseTo(0.9);
    expect(pose('recovery', 0.5).time).toBeCloseTo(1.45);
  });
  it('walks in by distance, flinches only between blows, holds the last frame of death', () => {
    expect(pose('enter', 5)).toEqual({ clip: 'walk', time: 0.3 });
    expect(pose('walk', 0, 0.1).clip).toBe('hurt');
    expect(pose('windup', 0.2, 0.1).clip).toBe('attack');
    expect(pose('dead', 9).clip).toBe('death');
    expect(pose('dead', 9).time).toBeCloseTo(1.2, 2);
  });
});
