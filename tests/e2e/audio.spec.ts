// Volume sliders: title and pause screens, persisted, and never mistaken for game input.
import { expect, test, type Page } from '@playwright/test';
import { openGame } from './helpers';

interface State { screen: string; sounds: { muted: boolean; counts: { shing?: number }; volumes: { master: number; effects: number; crowd: number } } }

const state = (page: Page): Promise<State> => page.evaluate(() => window.game!.state as State);
const step = (page: Page): Promise<void> => page.evaluate(() => window.game!.step(2));
const slider = (page: Page, name: string) => page.getByRole('slider', { name }).filter({ visible: true });
const focused = (page: Page) => page.evaluate(() => document.activeElement?.tagName);

test('volume sliders on title and pause, persisted, keyboard play intact', async ({ page }) => {
  const errors = await openGame(page);
  expect((await state(page)).sounds.volumes).toEqual({ master: 0.9, effects: 0.9, crowd: 0.8 });

  // A mouse click on a slider neither starts the game nor keeps the focus.
  await slider(page, 'Général').click();
  await step(page);
  let s = await state(page);
  expect(s.screen).toBe('title');
  expect(s.sounds.volumes.master).toBeCloseTo(0.5, 1);
  expect(await focused(page)).toBe('BODY');
  // That click was a user gesture: the samples come from a worker, with no error.
  await page.waitForTimeout(1500);

  // Keyboard on a focused slider, mute key, then Enter still starts.
  await slider(page, 'Foule').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('KeyM');
  await step(page);
  s = await state(page);
  expect([s.screen, s.sounds.volumes.crowd, s.sounds.muted]).toEqual(['title', 0.75, true]);
  await page.screenshot({ path: 'docs/screenshots/m2/09-volumes-title.png' });
  await page.keyboard.press('Enter');
  await step(page);
  expect((await state(page)).screen).toBe('select');
  await page.keyboard.press('Enter');
  await step(page);
  expect((await state(page)).screen).toBe('play');
  expect((await state(page)).sounds.counts.shing).toBe(1); // the sword is drawn as wave 1 opens
  expect(await focused(page)).toBe('BODY');

  // Pause: same values, Escape resumes even with a slider focused.
  await page.keyboard.press('Escape');
  await step(page);
  await expect(slider(page, 'Foule')).toHaveValue('75');
  await slider(page, 'Effets').focus();
  await page.keyboard.press('ArrowLeft');
  await step(page);
  await page.screenshot({ path: 'docs/screenshots/m2/10-volumes-pause.png' });
  s = await state(page);
  expect([s.screen, s.sounds.volumes.effects]).toEqual(['pause', 0.85]);
  await page.keyboard.press('Escape');
  await step(page);
  expect((await state(page)).screen).toBe('play');
  expect((await state(page)).sounds.counts.shing).toBe(1); // the sword is drawn as wave 1 opens

  const saved = (await state(page)).sounds.volumes;
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.game?.ready === true), { timeout: 30_000 }).toBe(true);
  expect((await state(page)).sounds.volumes).toEqual(saved);
  expect(errors).toEqual([]);
});
