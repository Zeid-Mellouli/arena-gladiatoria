import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { deviceTier, startsLow } from '../../src/engine/device';

const rules = config.mobile;

describe('device quality', () => {
  it('sorts phones, weak computers and the others', () => {
    expect(deviceTier({ coarse: true, cores: 8, memoryGb: 8 }, rules)).toBe('mobile');
    expect(deviceTier({ coarse: false, cores: 4, memoryGb: 4 }, rules)).toBe('weak');
    expect(deviceTier({ coarse: false, cores: 4, memoryGb: 8 }, rules)).toBe('desktop');
    // A browser that does not tell its memory is not called weak.
    expect(deviceTier({ coarse: false, cores: 2 }, rules)).toBe('desktop');
  });

  it('starts low on phones, never on a desktop under test', () => {
    expect(startsLow('mobile', null, true, rules)).toBe(true);
    expect(startsLow('weak', null, false, rules)).toBe(true);
    expect(startsLow('weak', null, true, rules)).toBe(false);
    expect(startsLow('desktop', null, false, rules)).toBe(false);
  });

  it('keeps the choice of the player and the config switch', () => {
    expect(startsLow('mobile', false, false, rules)).toBe(false);
    expect(startsLow('desktop', true, true, rules)).toBe(true);
    expect(startsLow('mobile', null, false, { ...rules, autoLow: false })).toBe(false);
  });
});
