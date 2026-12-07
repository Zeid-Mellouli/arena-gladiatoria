// Loading screen, favicon and the settings that stay after a reload.
import { expect, test } from '@playwright/test';
import { openGame } from './helpers';

test('loading screen goes away, settings stay, no errors @loop', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await openGame(page, 'test=1');
  await expect(page.locator('#loading')).toHaveCount(0);
  const icon = await page.locator('link[rel="icon"]').getAttribute('href');
  expect((await page.request.get(new URL(icon!, page.url()).href)).ok()).toBe(true);
  const box = page.locator('[data-id="performance"]').first();
  await box.check();
  await page.keyboard.press('KeyM');
  const info = () => page.evaluate(() => ({
    low: window.game!.debug.info().low,
    muted: (window.game!.state as { sounds: { muted: boolean } }).sounds.muted,
  }));
  await expect.poll(info).toEqual({ low: true, muted: true });
  await page.screenshot({ path: 'docs/screenshots/polish/title.png' });
  await page.reload();
  await page.waitForFunction(() => window.game?.ready === true);
  await expect(box).toBeChecked();
  expect(await info()).toEqual({ low: true, muted: true });

  await page.goto('/online.html?test=1');
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
  await expect(page.locator('#loading')).toHaveCount(0);
  await expect(page.locator('[data-screen="name"] [data-id="performance"]')).toBeChecked();
  await page.screenshot({ path: 'docs/screenshots/polish/online-name.png' });
  expect(errors, errors.join('\n')).toEqual([]);
});
