// The victory and defeat screens: panel readable, nothing 3D over it.
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openGame } from './helpers';

for (const result of ['victory', 'defeat'] as const) {
  test(`${result} screen @art`, async ({ page }) => {
    test.setTimeout(240_000);
    mkdirSync('docs/screenshots/end', { recursive: true });
    const errors = await openGame(page);
    await page.evaluate((r) => {
      const g = window.game!;
      g.start(); g.god(true); g.step(300, false);
      if (r === 'victory') {
        g.setWave(5);
        for (let n = 0; n < 600 && g.scene !== 'victory'; n++) { g.step(10, false); g.kill(); }
      } else {
        g.god(false);
        for (let n = 0; n < 900 && g.scene !== 'defeat'; n++) g.step(10, false);
      }
      g.step(150);
    }, result);
    expect(await page.evaluate(() => window.game!.scene)).toBe(result);
    await page.screenshot({ path: `docs/screenshots/end/${result}.png` });
    // Opaque, centred, nothing over it, and clear of the verdict medallion above the box.
    const panel = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('#hud .panel')!;
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, top: r.top, bottom: r.bottom, colour: getComputedStyle(el).backgroundColor };
    });
    expect(panel.colour).toBe('rgb(27, 16, 10)');
    expect(Math.abs(panel.x - 640)).toBeLessThan(2);
    expect(panel.top).toBeGreaterThan(150);
    expect(panel.bottom).toBeLessThan(700);
    expect(errors, errors.join('\n')).toEqual([]);
  });
}
