// Every style preset compiles and draws without errors. Screenshots go to
// docs/screenshots/styles/ so the user can compare the qualities before choosing.
import { expect, test } from '@playwright/test';
import { canvasStats, openGame } from './helpers';

const STYLES = ['realistic-pbr', 'stylized-pbr', 'toon', 'hand-painted', 'lowpoly', 'ps1', 'voxel', 'flat', 'chibi'];

for (const id of STYLES) {
  test(`style ${id} draws with no errors @styles`, async ({ page }) => {
    const errors = await openGame(page, `manual=1&test=1&style=${id}`);
    await page.evaluate(() => { window.game!.start(); window.game!.step(360); });
    const s = await canvasStats(page);
    await page.screenshot({ path: `docs/screenshots/styles/${id}.png` });
    expect(errors, errors.join('\n')).toEqual([]);
    expect(await page.evaluate(() => window.__errors)).toEqual([]);
    expect(await page.evaluate(() => (window.game!.state as { style: string }).style)).toBe(id);
    expect(s.stdLum).toBeGreaterThan(0.03);
  });
}
