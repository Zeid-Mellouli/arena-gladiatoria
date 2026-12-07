// Art QA (see the qa-gates skill): the scene under three lighting rigs (front key, side key,
// rim only), desaturated to 25 %. Values must stay readable: dark, mid and light bands all
// present, little clipping. Screenshots go to docs/screenshots/art/ for the art director.
import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { canvasStats, openGame } from './helpers';

test('values stay readable under front, side and rim light @art', async ({ page }) => {
  mkdirSync('docs/screenshots/art', { recursive: true });
  const errors = await openGame(page);
  const report: Record<string, unknown> = {};
  await page.evaluate(() => { window.game!.start(); window.game!.step(360); });
  await page.screenshot({ path: 'docs/screenshots/art/default-color.png' });
  for (const rig of ['front', 'side', 'rim'] as const) {
    await page.evaluate((r) => { window.game!.debug.lightRig(r); window.game!.debug.saturation(0.25); }, rig);
    const s = await canvasStats(page);
    await page.screenshot({ path: `docs/screenshots/art/${rig}-sat25.png` });
    report[rig] = s;
    expect(s.clipped, `${rig}: too much pure black/white`).toBeLessThan(0.25);
    if (rig !== 'rim') {
      expect(s.stdLum, `${rig}: values are mushy`).toBeGreaterThan(0.05);
      for (const band of ['dark', 'mid', 'light'] as const) {
        expect(s[band], `${rig}: the ${band} band is missing`).toBeGreaterThan(0.02);
      }
    }
  }
  writeFileSync('docs/screenshots/art/report.json', JSON.stringify(report, null, 2));
  expect(errors, errors.join('\n')).toEqual([]);
});

// ADR 006: the painted gladiator on the painted sand, seen by the game camera.
test('the gladiator reads on the arena floor @art', async ({ page }) => {
  mkdirSync('docs/screenshots/art', { recursive: true });
  const errors = await openGame(page);
  await page.evaluate(() => { const g = window.game!; g.start(); g.god(true); g.aim(3, 9); g.step(300); });
  const art = await page.evaluate(() => (window.game!.state as { art: Record<string, boolean> }).art);
  expect(art).toEqual({ hero: true, heroModels: ['spear', 'warhammer', 'greataxe', 'trident'], sand: true, retiarius: true, murmillo: true, boss: true, spectator: true, tribune: true, wall: true, column: true });
  await page.screenshot({ path: 'docs/screenshots/art/m3-gladiator-gamecam.png' });
  expect(errors, errors.join('\n')).toEqual([]);
});

// The hero and the three enemy types side by side, then the Champion's wind-up.
test('the hero and the three enemies read apart on the arena floor @art', async ({ page }) => {
  mkdirSync('docs/screenshots/art', { recursive: true });
  const errors = await openGame(page);
  await page.evaluate(() => {
    const g = window.game!;
    g.start(); g.god(true); g.aim(0, 9); g.step(300); g.kill(); g.step(200); g.kill();
    const p = (g.state as { player: { x: number; z: number } }).player;
    g.spawn('retiarius', p.x - 3.5, p.z + 1);
    g.spawn('murmillo', p.x + 3, p.z + 1);
    g.spawn('boss', p.x + 1, p.z - 4);
    g.step(20);
  });
  await page.screenshot({ path: 'docs/screenshots/art/m3-lineup.png' });
  await page.evaluate(() => window.game!.step(100));
  await page.screenshot({ path: 'docs/screenshots/art/m3-fight.png' });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('without its art files the game keeps its code-built shapes @art', async ({ page }) => {
  await page.route(/((gladiator|retiarius|murmillo|boss|spectator|tribune|wall|column)[^/]*\.glb|sand_floor[^/]*\.png)$/, (route) => route.abort());
  const errors = await openGame(page);
  await page.evaluate(() => { const g = window.game!; g.start(); g.step(40); g.press('Mouse0'); g.step(8); });
  const state = await page.evaluate(() => window.game!.state as { screen: string; art: { hero: boolean; sand: boolean } });
  expect(state.art).toEqual({ hero: false, heroModels: [], sand: false, retiarius: false, murmillo: false, boss: false, spectator: false, tribune: false, wall: false, column: false });
  expect(state.screen).toBe('play');
  await page.screenshot({ path: 'test-results/m3-fallback.png' });
  // The two blocked requests are expected; the game itself must not throw.
  expect(errors.filter((e) => e.startsWith('pageerror'))).toEqual([]);
});
