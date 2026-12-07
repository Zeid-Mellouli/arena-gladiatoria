// Names and saved settings.
import { describe, expect, it } from 'vitest';
import { cleanName, NAME_LENGTH } from '../../shared/net/protocol';
import { loadMuted, loadPerformance, saveMuted, savePerformance } from '../../src/ui/settings';

describe('player names', () => {
  it('keeps letters, drops the rest, and never comes out empty', () => {
    expect(cleanName('  Alba   <b>  ')).toBe('Alba b');
    expect(cleanName('<>!?')).toBe('Gladiateur');
    expect(cleanName('Éloïse_2.0-x')).toBe('Éloïse_2.0-x');
  });
  it('is cut by characters, not through one', () => {
    const wide = '𠜎'.repeat(NAME_LENGTH + 4);
    expect(cleanName(wide)).toBe('𠜎'.repeat(NAME_LENGTH));
  });
});

describe('saved settings', () => {
  const store = () => {
    const map = new Map<string, string>();
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
  };
  it('are off at first and come back as saved', () => {
    const s = store();
    expect([loadPerformance(s), loadMuted(s)]).toEqual([false, false]);
    savePerformance(true, s);
    expect([loadPerformance(s), loadMuted(s)]).toEqual([true, false]);
    saveMuted(true, s);
    savePerformance(false, s);
    expect([loadPerformance(s), loadMuted(s)]).toEqual([false, true]);
  });
  it('survive a storage that refuses', () => {
    const broken = { getItem: (): string => { throw new Error('blocked'); }, setItem: (): void => { throw new Error('full'); } };
    expect(loadMuted(broken)).toBe(false);
    expect(() => saveMuted(true, broken)).not.toThrow();
  });
});
