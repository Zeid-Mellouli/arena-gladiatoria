// The five classes in game, side by side, for review.
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { openGame } from './helpers';

const CLASSES = ['sword', 'spear', 'warhammer', 'greataxe', 'trident'] as const;
const OUT = 'docs/screenshots/classes';

/** The gladiator as the game camera sees it, cut out of the frame. */
async function portrait(page: Page, id: string): Promise<string> {
  await page.evaluate((c) => { const g = window.game!; g.start(c); g.god(true); g.step(300, false); g.kill(); g.aim(1.5, 4); g.step(40); g.kill(); g.step(2); }, id);
  const buf = await page.screenshot({ clip: { x: 520, y: 250, width: 240, height: 270 } });
  return buf.toString('base64');
}

test('the classes side by side @art', async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  const errors = await openGame(page);
  await page.evaluate(() => { window.game!.select(); window.game!.step(30); });
  await page.screenshot({ path: `${OUT}/selection.png` });
  const shots: string[] = [];
  for (const id of CLASSES) shots.push(await portrait(page, id));
  const sheet = await page.evaluate(async (list) => {
    const canvas = document.createElement('canvas');
    canvas.width = 240 * list.length; canvas.height = 270;
    const c = canvas.getContext('2d')!;
    for (let i = 0; i < list.length; i++) {
      const img = new Image();
      img.src = `data:image/png;base64,${list[i]}`;
      await img.decode();
      c.drawImage(img, i * 240, 0);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }, shots);
  writeFileSync(`${OUT}/side-by-side.png`, Buffer.from(sheet, 'base64'));
  expect(errors, errors.join(String.fromCharCode(10))).toEqual([]);
});
