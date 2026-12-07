import { expect, test } from '@playwright/test';
import { canvasStats, openGame } from './helpers';

test('boots on the title with no errors and draws a real image @boot', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => window.game!.step(2));
  const stats = await canvasStats(page);
  await page.screenshot({ path: 'docs/screenshots/boot.png' });
  expect(await page.evaluate(() => window.game!.scene)).toBe('title');
  expect(errors, errors.join('\n')).toEqual([]);
  expect(await page.evaluate(() => window.__errors)).toEqual([]);
  expect(stats.width).toBeGreaterThan(0);
  expect(stats.stdLum, 'the image is flat (black or one colour)').toBeGreaterThan(0.04);
  expect(stats.uniqueColors, 'too few colours: is the scene drawn?').toBeGreaterThan(40);
});

test('Enter starts, the player moves with the keyboard, and the same seed repeats exactly @boot', async ({ page }) => {
  const run = async (): Promise<unknown> => {
    await openGame(page, 'manual=1&test=1&seed=7');
    await page.keyboard.press('Enter'); // title -> class selection
    await page.evaluate(() => window.game!.step(1));
    await page.keyboard.press('Digit1');
    return page.evaluate(() => {
      const g = window.game!;
      g.step(2);
      g.hold('KeyW', true); g.step(60); g.release('KeyW'); g.step(300);
      return g.state;
    });
  };
  const first = (await run()) as { screen: string; player: { z: number } };
  expect(first.screen).toBe('play');
  expect(first.player.z).toBeLessThan(-3);
  expect(await run()).toEqual(first);
});

test('the real-time loop runs with mouse and keyboard, no errors @boot', async ({ page }) => {
  test.setTimeout(150_000); // real time under software rendering: up to 47 s on an idle machine
  const errors = await openGame(page, 'test=1');
  await page.mouse.click(150, 600);
  await expect.poll(() => page.evaluate(() => window.game!.scene)).toBe('select');
  await page.getByRole('button', { name: /Glaive et bouclier/ }).click();
  await expect.poll(() => page.evaluate(() => window.game!.scene)).toBe('play');
  await page.mouse.move(900, 300);
  await page.keyboard.down('KeyD');
  await expect.poll(() => page.evaluate(() => (window.game!.state as { player: { x: number } }).player.x), { timeout: 20_000 }).toBeGreaterThan(1);
  await page.keyboard.up('KeyD');
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => (window.game!.state as { player: { combo: number } }).player.combo)).toBeGreaterThan(0);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.game!.scene)).toBe('pause');
  await page.getByRole('button', { name: 'Reprendre' }).click();
  await expect.poll(() => page.evaluate(() => window.game!.scene)).toBe('play');
  expect(errors, errors.join('\n')).toEqual([]);
});
