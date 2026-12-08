// The crowd's beasts as the client draws them: the three side by side for the eye, the live path fed
// with server messages, and the code-built shape when a file fails to load.
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const DIR = 'docs/screenshots/beasts';

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto('/online.html?test=1&server=ws://localhost:8091');
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
  return errors;
}

type Shown = { kind: string; clip: string; time: number; rigged: boolean; telegraph: boolean } | null;
const base = { gate: 0, hp: 100, hpMax: 160, flash: 0, t: 0.4, telegraph: null };

/** Lion warning of its blow, tiger walking, elephant standing, a gladiator for scale. */
async function lineUp(page: Page): Promise<void> {
  await page.evaluate((b) => window.online!.stage({
    beasts: [
      { ...b, kind: 'lion', x: -4.6, z: 0.4, heading: 0.7, action: 'windup', telegraph: { x: -3.7, z: 1.5, radius: 1.1, progress: 0.6 } },
      { ...b, kind: 'tiger', x: -1.2, z: 0.6, heading: -0.9, action: 'walk', hp: 65, hpMax: 130 },
      { ...b, kind: 'elephant', x: 4.4, z: -0.4, heading: -0.6, action: 'idle', hp: 320, hpMax: 400 },
    ],
    gladiator: { x: 1.2, z: 1.2, heading: 0.3, cls: 'sword' },
  }), base);
  await page.addStyleTag({ content: '#hud { display: none; }' });
  await page.waitForTimeout(1500);
}

test('three beasts in the arena with a gladiator for scale @art', async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(DIR, { recursive: true });
  const errors = await open(page);
  await lineUp(page);
  const shown = await page.evaluate(() => window.online!.staged as Shown[]);
  expect(shown.map((s) => [s!.kind, s!.clip, s!.rigged])).toEqual([['lion', 'attack', true], ['tiger', 'walk', true], ['elephant', 'idle', true]]);
  await page.screenshot({ path: `${DIR}/arena.png` });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('a beast sent by the server is drawn and its kill is told @online', async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(DIR, { recursive: true });
  const errors = await open(page);
  await page.evaluate(() => {
    const feed = window.online!.feed;
    const players = [{ slot: 0, name: 'Alba', cls: 'sword' as const }, { slot: 1, name: 'Brutus', cls: 'spear' as const }];
    feed({ t: 'room', id: '0badcafe', code: 'ABCDE', private: false, phase: 'fight', you: 0, host: 0, players: players.map((p) => ({ ...p, ready: true, connected: true })) });
    feed({ t: 'start', players });
    const beast = { kind: 'lion' as const, gate: 0, x: 1.5, z: 0, heading: -1.57, hp: 90, hpMax: 160, action: 'windup' as const, t: 0.5, flash: 0, telegraph: { x: 0.1, z: 0, radius: 1.1, progress: 0.6 } };
    const peer = (slot: number, x: number, action: 'idle' | 'dead') => [slot, x, 0, 1.57, action === 'dead' ? 0 : 80, action, 0, 0, 0, 0, 0, 0, 0] as const;
    feed({
      t: 'snap', k: 600, cd: 0, ack: 0, you: null, ps: [[...peer(0, -0.2, 'idle')], [...peer(1, -3, 'dead')]],
      ev: [['out', 1, -2, -3, 0, 0], ['hit', -2, 0, 1.5, 0, 14], ['windup', -2, -1, 0.1, 0, 0]], beast, crowd: 0,
      vote: { id: 1, open: false, left: 0, options: [], tally: [], last: null },
    });
  });
  await expect(page.getByText('Brutus a été tué par la bête')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.online!.beast as Shown)).toMatchObject({ kind: 'lion', clip: 'attack', rigged: true, telegraph: true });
  await page.screenshot({ path: `${DIR}/fight.png` });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('the beast is heard by one who has no gladiator @online', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await open(page);
  await page.keyboard.press('Shift'); // first gesture: the audio context starts
  await page.evaluate(() => {
    const feed = window.online!.feed;
    const players = [{ slot: 0, name: 'Alba', cls: 'sword' as const }, { slot: 1, name: 'Brutus', cls: 'spear' as const }];
    // Seat -1: a spectator.
    feed({ t: 'room', id: '0badcafe', code: 'ABCDE', private: false, phase: 'fight', you: -1, host: 0, players: players.map((p) => ({ ...p, ready: true, connected: true })) });
    feed({ t: 'start', players });
    const beast = { kind: 'elephant' as const, gate: 0, x: 1.5, z: 0, heading: -1.57, hp: 90, hpMax: 400, action: 'windup' as const, t: 0.5, flash: 0, telegraph: null };
    feed({
      t: 'snap', k: 600, cd: 0, ack: 0, you: null, ps: [], beast, crowd: 0,
      ev: [['roar', -2, -1, 8, 0, 0], ['windup', -2, -1, 0.1, 0, 0], ['hit', -2, 0, 1.5, 0, 14], ['kill', -2, 0, 1.5, 0, 0]],
      vote: { id: 1, open: false, left: 0, options: [], tally: [], last: null },
    });
  });
  await expect.poll(() => page.evaluate(() => window.online!.sounds.counts.elephantDeath ?? 0), { timeout: 30_000 }).toBe(1);
  const heard = await page.evaluate(() => window.online!.sounds);
  expect(heard.unlocked).toBe(true);
  expect(heard.counts).toMatchObject({ trumpet: 1, trumpetShort: 1, elephantHurt: 1, elephantDeath: 1, hit: 1, kill: 1 });
  expect(heard.counts.roar ?? 0).toBe(0);
  expect(heard.counts.windup ?? 0).toBe(0);
  await page.keyboard.press('KeyM');
  await expect.poll(() => page.evaluate(() => window.online!.sounds.muted)).toBe(true);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('a beast file that fails to load gives the code-built shape @art', async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(DIR, { recursive: true });
  await page.route(/(lion|tiger|elephant)[^/]*\.glb/, (route) => route.fulfill({ status: 404, body: '' }));
  const errors = await open(page);
  await lineUp(page);
  const shown = await page.evaluate(() => window.online!.staged as Shown[]);
  expect(shown.map((s) => s!.rigged)).toEqual([false, false, false]);
  await page.screenshot({ path: `${DIR}/fallback.png` });
  // The browser reports the refused files; nothing else may go wrong.
  expect(errors.filter((e) => !e.includes('404'))).toEqual([]);
});
