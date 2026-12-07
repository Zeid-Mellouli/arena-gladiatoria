// Decor screenshots for review: calm crowd, excited crowd, the emperor up close.
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openGame } from './helpers';

test.use({ deviceScaleFactor: 2 });

test('decor views: calm crowd, excited crowd, emperor @art', async ({ page }) => {
  mkdirSync('docs/screenshots/decor', { recursive: true });
  const errors = await openGame(page);
  const shot = (name: string, clip?: { x: number; y: number; width: number; height: number }) =>
    page.screenshot({ path: `docs/screenshots/decor/${name}.png`, clip, scale: clip ? 'device' : 'css' });
  // Wave intro: the wide shot.
  await page.evaluate(() => { const g = window.game!; g.start(); g.god(true); g.step(90); });
  await shot('calm-wide');
  await shot('emperor-close', { x: 440, y: 40, width: 400, height: 240 });
  await page.evaluate(() => { const g = window.game!; g.crowd(100); g.step(40); });
  await shot('excited-wide');
  // Combat framing near the north wall.
  await page.evaluate(() => { const g = window.game!; g.step(240); g.kill(); g.hold('KeyW'); g.step(150); g.release('KeyW'); g.kill(); g.step(60); });
  await shot('calm-combat');
  expect(errors, errors.join('\n')).toEqual([]);
});

// A real wave 1 fight, played by the bot: no cheat, no spawned enemy.
test('wave 1 fight @art', async ({ page }) => {
  mkdirSync('docs/screenshots/decor', { recursive: true });
  const errors = await openGame(page);
  await page.evaluate(() => {
    const g = window.game!;
    g.start(); g.bot(true);
    const busy = (): boolean => {
      const s = g.state as { time: number; enemies: { action: string }[] };
      return s.time > 25 && s.enemies.filter((e) => e.action !== 'dead').length >= 2 && s.enemies.some((e) => e.action === 'windup');
    };
    for (let n = 0; n < 6000 && !busy(); n++) g.step(1, false);
    g.step(12);
  });
  await page.screenshot({ path: 'docs/screenshots/decor/wave1-fight.png', scale: 'css' });
  expect(errors, errors.join(String.fromCharCode(10))).toEqual([]);
});
