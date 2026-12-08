// The two text files stay twins, and every key the code asks for exists in them.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fr from '../../data/text/fr.json';
import en from '../../data/text/en.json';
import waves from '../../data/levels/waves.json';
import { CFG } from '../../shared/sim/data';
import { CLASS_IDS } from '../../shared/sim/weapons';
import { VOTE_OPTIONS } from '../../shared/sim/vote';
import { CHANNELS } from '../../src/audio/volumes';
import { detectLang } from '../../src/i18n';

const FR: Record<string, string> = fr;
const EN: Record<string, string> = en;
const params = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const sources = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? sources(path) : /\.(ts|html)$/.test(name) ? [path] : [];
});
// sounds.html and its sound board are a workshop tool, not part of the game.
const code = [...sources('src'), ...sources('server'), ...sources('shared'), 'index.html', 'online.html']
  .filter((path) => !path.endsWith('soundboard.ts'))
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n');

/** Quoted strings that start like a key; `${…}` parts stand for any word. */
function usedKeys(): string[] {
  const namespaces = [...new Set(Object.keys(FR).map((k) => k.split('.')[0]))].join('|');
  const literal = new RegExp(`(['"\`])((?:${namespaces})\\.(?:[\\w.]|\\$\\{[^}]*\\})+)\\1`, 'g');
  return [...new Set([...code.matchAll(literal)].map((m) => m[2]))].filter((k) => !/\.(html|json|ts|glb|png)$/.test(k));
}

describe('texts', () => {
  it('has the same keys in French and English', () => {
    expect(Object.keys(EN).sort()).toEqual(Object.keys(FR).sort());
  });

  it('has no empty value', () => {
    for (const [key, value] of [...Object.entries(FR), ...Object.entries(EN)]) expect(value.trim(), key).not.toBe('');
  });

  it('uses the same {parameters} in both languages', () => {
    for (const key of Object.keys(FR)) expect(params(EN[key] ?? ''), key).toEqual(params(FR[key]));
  });

  it('has every key written in the code', () => {
    const used = usedKeys();
    expect(used.length).toBeGreaterThan(100);
    const keys = Object.keys(FR);
    for (const key of used) {
      if (!key.includes('${')) { expect(keys, key).toContain(key); continue; }
      const pattern = new RegExp(`^${key.split(/\$\{[^}]*\}/).map((p) => p.replace(/\./g, '\\.')).join('\\w+')}$`);
      expect(keys.some((k) => pattern.test(k)), key).toBe(true);
    }
  });

  it('has every key built at run time', () => {
    // 'resume' is the one server error that is never shown.
    const protocol = readFileSync('shared/net/protocol.ts', 'utf8');
    const errors = [...protocol.match(/export type ErrorCode =([^;]+);/)![1].matchAll(/'(\w+)'/g)].map((m) => m[1]).filter((c) => c !== 'resume');
    expect(errors.length).toBeGreaterThan(10);
    const built = [
      ...errors.map((c) => `online.error.${c}`),
      ...['connecting', 'reconnecting', 'lost'].map((s) => `online.link.${s}`),
      ...CLASS_IDS.flatMap((id) => ['name', 'desc', 'attack', 'block', 'special', 'specialName'].map((k) => `class.${id}.${k}`)),
      ...CFG.upgrades.flatMap((u) => [`upgrade.${u.id}.name`, `upgrade.${u.id}.desc`]),
      ...VOTE_OPTIONS.map((o) => `vote.${o}`),
      ...VOTE_OPTIONS.filter((o) => o !== 'nothing').map((o) => `vote.won.${o}`),
      ...CHANNELS.map((c) => `volume.${c}`),
      ...['move', 'aim', 'attack', 'block', 'dodge', 'special', 'pause', 'mute'].map((k) => `controls.${k}`),
      ...waves.waves.map((w) => w.nameKey),
    ];
    for (const key of built) expect(Object.keys(FR), key).toContain(key);
  });
});

describe('default language', () => {
  it('is French for French browsers, English for the others', () => {
    for (const tag of ['fr', 'fr-FR', 'fr-CA', 'FR-be']) expect(detectLang(tag), tag).toBe('fr');
    for (const tag of ['en-US', 'de-DE', 'es', 'fro', '']) expect(detectLang(tag), tag).toBe('en');
  });
});
