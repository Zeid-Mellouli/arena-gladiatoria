// The whole loop: title -> 5 waves (murmillo, phase 2, crowd, mute) -> victory -> replay, then defeat.
// Wave 1 is fought for real.
import { expect, test, type Page } from '@playwright/test';
import { openGame } from './helpers';

interface State {
  screen: string; score: number;
  wave: { index: number };
  player: { hp: number; class: string };
  upgrades: { offered: string[]; taken: string[] };
  boss: { id: number; hp: number; phase: number; action: string } | null;
  telegraphs: { kind: string }[];
  enemies: { kind: string; action: string; shieldUp: boolean }[];
  crowd: { excitement: number; favor: boolean; favorLeft: number };
  sounds: { muted: boolean; unlocked: boolean; counts: Record<string, number> };
}

const state = (page: Page): Promise<State> => page.evaluate(() => window.game!.state as State);
const shot = async (page: Page, name: string): Promise<void> => {
  await page.evaluate(() => window.game!.step(1));
  await page.screenshot({ path: `docs/screenshots/m2/${name}.png` });
};

/** Steps without drawing until the condition holds (checked every 10 steps). */
async function until(page: Page, what: 'upgrade' | 'victory' | 'defeat' | 'windup' | 'telegraph', maxSteps: number): Promise<void> {
  const ok = await page.evaluate(({ w, max }) => {
    const g = window.game!;
    for (let n = 0; n < max; n += 10) {
      const s = g.state as State;
      if (w === 'windup' ? s.enemies.some((e) => e.action === 'windup') : w === 'telegraph' ? s.telegraphs.length > 0 : s.screen === w) return true;
      g.step(10, false);
    }
    return false;
  }, { w: what, max: maxSteps });
  expect(ok, `never reached ${what}: ${JSON.stringify(await state(page))}`).toBe(true);
}

test('title, 5 waves, victory, replay, defeat, with no console error', async ({ page }) => {
  test.setTimeout(420_000);
  const errors = await openGame(page, 'manual=1&test=1&seed=2');
  await shot(page, '01-title');
  // A real key press unlocks WebAudio and mutes; a second one restores the sound.
  await page.keyboard.press('KeyM');
  await page.evaluate(() => window.game!.step(1));
  let s = await state(page);
  expect([s.sounds.muted, s.sounds.unlocked]).toEqual([true, true]);
  await expect(page.getByText('Son coupé')).toHaveCount(1);
  await page.keyboard.press('KeyM');
  await page.evaluate(() => window.game!.step(1));
  expect((await state(page)).sounds.muted).toBe(false);
  await page.evaluate(() => { window.game!.press('Enter'); window.game!.step(1); });
  expect((await state(page)).screen).toBe('select');
  await shot(page, '01b-classes');
  await page.evaluate(() => { window.game!.press('Enter'); window.game!.step(1); });
  expect((await state(page)).screen).toBe('play');
  expect((await state(page)).player.class).toBe('sword');
  await page.evaluate(() => window.game!.step(30, false));
  await shot(page, '02-intro');

  // Wave 1, fought through the same orders as a player (bot, no cheat).
  await page.evaluate(() => window.game!.bot(true));
  await until(page, 'windup', 3000);
  await shot(page, '03-combat');
  // First blow landed: a floating damage number, captured a few steps later.
  await page.evaluate(() => {
    const g = window.game!;
    const hits = (): number => (g.state as { sounds: { counts: { hit?: number } } }).sounds.counts.hit ?? 0;
    const before = hits();
    for (let n = 0; n < 1200 && hits() === before; n++) g.step(1, false);
    g.step(8, false);
  });
  await shot(page, '03b-damage');
  await until(page, 'upgrade', 20000);
  s = await state(page);
  expect(s.sounds.counts.gong).toBeGreaterThan(0);
  expect(s.sounds.counts.swing).toBeGreaterThan(0);
  expect(s.player.hp).toBeGreaterThan(0);
  expect(s.score).toBeGreaterThanOrEqual(400);
  expect(s.upgrades.offered).toHaveLength(3);
  await shot(page, '04-upgrade');
  await page.evaluate(() => { window.game!.bot(false); window.game!.step(30, false); window.game!.press('Digit2'); window.game!.step(1); });
  s = await state(page);
  expect(s.wave.index).toBe(2);
  expect(s.upgrades.taken).toHaveLength(1);

  // Pause freezes, Escape resumes.
  await page.evaluate(() => { window.game!.press('Escape'); window.game!.step(1); });
  expect((await state(page)).screen).toBe('pause');
  await shot(page, '05-pause');
  await page.evaluate(() => { window.game!.press('Escape'); window.game!.step(1); });

  // Wave 2 opens with a murmillo: shield up, then a wind-up with its red ground marker.
  await page.evaluate(() => {
    const g = window.game!;
    g.god(true);
    for (let n = 0; n < 900 && !(g.state as State).enemies.some((e) => e.kind === 'murmillo' && e.action === 'walk'); n++) g.step(5, false);
  });
  s = await state(page);
  expect(s.enemies.find((e) => e.kind === 'murmillo')?.shieldUp).toBe(true);
  await page.evaluate(() => {
    const g = window.game!;
    for (let n = 0; n < 900 && !(g.state as State).enemies.some((e) => e.kind === 'murmillo' && e.action === 'windup'); n++) g.step(5, false);
    g.step(35, false);
  });
  expect((await state(page)).enemies.some((e) => e.kind === 'murmillo' && e.action === 'windup')).toBe(true);
  await shot(page, '05b-murmillo');

  // Crowd gauge: it fills, then the full gauge starts the favour.
  await page.evaluate(() => { window.game!.crowd(60); window.game!.step(1); });
  expect((await state(page)).crowd.excitement).toBeCloseTo(60, 0);
  await page.evaluate(() => { window.game!.crowd(100); window.game!.step(30); });
  s = await state(page);
  expect(s.crowd.favor).toBe(true);
  expect(s.crowd.excitement).toBeLessThan(100);
  await shot(page, '05c-favor');

  // Waves 2 to 4: cheats allowed.
  for (let wave = 2; wave <= 4; wave++) {
    expect((await state(page)).wave.index).toBe(wave);
    await page.evaluate(() => {
      const g = window.game!;
      g.god(true);
      for (let n = 0; n < 2000 && g.scene !== 'upgrade'; n++) { g.step(10, false); g.kill(); }
    });
    expect((await state(page)).screen).toBe('upgrade');
    expect(await page.evaluate(() => window.game!.pick(0))).toBe(true);
  }

  // Wave 5: the Champion, with his ground telegraphs.
  await page.evaluate(() => { window.game!.god(true); window.game!.bot(true); });
  await until(page, 'telegraph', 3000);
  await page.evaluate(() => window.game!.step(40, false));
  expect((await state(page)).boss).not.toBeNull();
  await shot(page, '06-boss');

  // Phase 2 at half health: a roar, a message, two retiarii.
  await page.evaluate(() => {
    const g = window.game!;
    g.bot(false);
    const boss = (g.state as State).boss!;
    g.damage(boss.id, boss.hp - 590);
    g.step(30, false);
  });
  s = await state(page);
  expect(s.boss?.phase).toBe(2);
  expect(s.boss?.action).toBe('roar');
  expect(s.enemies.filter((e) => e.kind === 'retiarius')).toHaveLength(2);
  expect(s.sounds.counts.roar).toBe(1);
  await shot(page, '06b-phase2');
  await page.evaluate(() => window.game!.bot(true));
  await until(page, 'victory', 40000);
  await shot(page, '07-victory');
  expect((await state(page)).upgrades.taken).toHaveLength(4);

  // Replay with Enter: everything back to zero.
  await page.evaluate(() => { const g = window.game!; g.bot(false); g.step(30, false); g.press('Enter'); g.step(1); });
  s = await state(page);
  expect(s.screen).toBe('play');
  expect([s.wave.index, s.score, s.player.hp, s.upgrades.taken.length]).toEqual([1, 0, 100, 0]);

  // Defeat: stand still.
  await until(page, 'defeat', 20000);
  expect((await state(page)).player.hp).toBe(0);
  await shot(page, '08-defeat');
  await page.getByRole('button', { name: 'Écran titre' }).filter({ visible: true }).click();
  await page.evaluate(() => window.game!.step(1));
  expect((await state(page)).screen).toBe('title');

  // Back to the selection: arrows and Enter, replay keeps the class, then the mouse picks another.
  const key = (code: string): Promise<void> => page.evaluate((c) => { window.game!.press(c); window.game!.step(1); }, code);
  await key('Enter');
  await key('ArrowRight');
  await key('Enter');
  s = await state(page);
  expect([s.screen, s.player.class]).toEqual(['play', 'spear']);
  await key('Escape');
  await page.getByRole('button', { name: 'Recommencer' }).click();
  await key('KeyZ');
  expect((await state(page)).player.class).toBe('spear');
  await key('Escape');
  await page.getByRole('button', { name: 'Écran titre' }).filter({ visible: true }).click();
  await page.evaluate(() => window.game!.step(1));
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.evaluate(() => window.game!.step(1));
  await page.getByRole('button', { name: /Marteau de guerre/ }).click();
  await page.evaluate(() => window.game!.step(90));
  s = await state(page);
  expect([s.screen, s.player.class]).toEqual(['play', 'warhammer']);
  await shot(page, '09-warhammer');
  for (const id of ['sword', 'spear', 'warhammer', 'greataxe', 'trident']) {
    await page.evaluate((c) => { const g = window.game!; g.start(c); g.step(30, false); g.aim(0, 9); g.step(1); }, id);
    await shot(page, `10-class-${id}`);
  }

  expect(errors, errors.join('\n')).toEqual([]);
  expect(await page.evaluate(() => window.__errors)).toEqual([]);
});
