// Phones (390x844, 844x390) and the small screen 640x360: no sideways overflow, 44 px targets, no
// field that would zoom, the notch, the betting panel off the arena, low quality. Pictures in
// docs/screenshots/mobile/.
import { expect as base, test, type Browser, type Page } from '@playwright/test';

const DIR = 'docs/screenshots/mobile';
const SIZES = [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 640, height: 360 }];
const expect = base.configure({ timeout: 30_000 });

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

type Size = (typeof SIZES)[number];
const tag = (s: Size): string => `${s.width}x${s.height}`;
const id = (page: Page, name: string) => page.locator(`[data-id="${name}"]`);

async function phone(browser: Browser, size: Size): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'fr-FR' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return { page, errors };
}

/** What a finger or the glass would complain about on the screen as it stands. */
function faults(page: Page, width: number): Promise<string[]> {
  return page.evaluate((width) => {
    const found: string[] = [];
    // A page wider than the phone makes a mobile browser widen its viewport.
    if (innerWidth !== width || document.documentElement.scrollWidth > width) found.push(`page ${innerWidth}/${document.documentElement.scrollWidth}`);
    for (const e of document.querySelectorAll<HTMLElement>('#hud *')) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || !e.checkVisibility()) continue;
      const name = `${e.tagName.toLowerCase()} ${e.dataset.id ?? e.dataset.act ?? e.getAttribute('class')}`;
      // The gauge's fill is scaled inside a clipping box.
      if (!e.matches('.fill, .gauge *') && (r.left < -0.5 || r.right > width + 0.5)) found.push(`${name} sticks out ${Math.round(r.left)}..${Math.round(r.right)}`);
      if (e.matches('.screen, .panel, .list, .bets, .stands, .box') && getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) found.push(`${name} scrolls sideways`);
      if (e.matches('button, a, label.perf, input:not([type=checkbox])') && (r.height < 43.5 || r.width < 43.5)) found.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (e.matches('input:not([type=checkbox]):not([type=range])') && parseFloat(getComputedStyle(e).fontSize) < 16) found.push(`${name} zooms`);
    }
    return found;
  }, width);
}

async function check(page: Page, size: Size, name: string): Promise<void> {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${DIR}/${name}-${tag(size)}.png` });
  expect.soft(await faults(page, size.width), `${name} ${tag(size)}`).toEqual([]);
}

for (const size of SIZES) {
  test(`solo fits a ${tag(size)} phone @mobile`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, errors } = await phone(browser, size);
    await page.goto('/?manual=1&test=1');
    await expect.poll(() => page.evaluate(() => window.game?.ready === true)).toBe(true);
    const meta = await page.locator('meta[name=viewport]').getAttribute('content');
    expect(meta).toContain('viewport-fit=cover');
    expect(meta).toContain('user-scalable=no');
    // The device chose low quality, test mode or not.
    expect(await page.evaluate(() => window.game!.debug.info().low)).toBe(true);
    await page.evaluate(() => window.game!.step(2));
    await check(page, size, 'solo-title');
    await page.evaluate(() => { window.game!.select(); window.game!.step(2); });
    await check(page, size, 'solo-select');
    await page.evaluate(() => { window.game!.start('sword'); window.game!.god(true); window.game!.setWave(3); window.game!.step(400); });
    await check(page, size, 'solo-play');
    await page.evaluate(() => { window.game!.press('Escape'); window.game!.step(2); });
    await check(page, size, 'solo-pause');
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test(`online lobby, stands and bets fit a ${tag(size)} phone @mobile`, async ({ browser }) => {
    test.setTimeout(300_000);
    const { page, errors } = await phone(browser, size);
    await page.goto('/online.html?test=1&server=ws://localhost:8091');
    await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
    await check(page, size, 'online-name');
    await id(page, 'name').fill('Spectatrix');
    await id(page, 'connect').tap();
    await expect(id(page, 'create')).toBeVisible();
    await check(page, size, 'online-menu');

    // Fed by hand: the largest room and the longest names.
    const names = ['Alba', 'Brutus', 'Cassia', 'Maximilianus16c', 'Livia'];
    await page.evaluate((names) => window.online!.feed({
      t: 'room', id: '0badcafe', code: 'ABCDE', private: true, phase: 'lobby', you: 0, host: 0,
      players: names.map((name, slot) => ({ slot, name, cls: 'warhammer', ready: true, connected: true })),
    }), names);
    await check(page, size, 'online-room');

    const watch = (open: boolean) => page.evaluate(({ open, names }) => {
      const send = window.online!.feed;
      const players = names.map((name, slot) => ({ slot, name, cls: 'sword' as const }));
      send({ t: 'watching', id: '0badcafe', host: 'Maximilianus16c', private: false, phase: 'fight', players });
      send({
        t: 'snap', k: 6, cd: open ? 9 : 0, ack: 0, you: null, ps: players.map((p) => [p.slot, -8 + 4 * p.slot, 0, 0, 100, 'idle' as const, 0, 0, 0, 0, 0, 0, 0]),
        ev: [], beast: null, crowd: 75, vote: { id: 1, open: !open, left: 9, options: ['lion', 'tiger', 'elephant', 'nothing'], tally: [1, 0, 3, 0], last: null },
      });
      send({
        t: 'bets', balance: 1000, open, left: open ? 12 : 0, odds: 5, min: 1, max: 500, bet: null,
        result: null, top: players.map((p) => ({ name: p.name, tokens: 100, you: p.slot === 0 })),
      });
    }, { open, names });

    /** Panels over each other, or leaving the screen. */
    const clashes = () => page.evaluate(() => {
      const box = (s: string) => ({ s, r: document.querySelector(s)!.getBoundingClientRect() });
      const panels = ['[data-id="fighters"]', '.watchbar', '.col.right > .box:first-child', '[data-id="bets"]', '[data-id="stands"]']
        .map(box).filter((b) => b.r.width > 0);
      const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      const found = panels.flatMap((a, i) => panels.slice(i + 1).filter((b) => hit(a.r, b.r)).map((b) => `${a.s} over ${b.s}`));
      for (const p of panels) if (p.r.top < -0.5 || p.r.bottom > innerHeight + 0.5) found.push(`${p.s} leaves the screen`);
      return found;
    });
    const betsOverArena = () => page.evaluate(() => {
      const a = document.querySelector('[data-id="bets"]')!.getBoundingClientRect();
      const b = document.querySelector('#game')!.getBoundingClientRect();
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    });

    await watch(true);
    await expect(id(page, 'betForm')).toBeVisible();
    await check(page, size, 'online-bet-open');
    expect.soft(await clashes(), 'window open').toEqual([]);
    expect.soft(await betsOverArena(), 'the open bet panel is off the arena').toBe(false);
    // The whole form is reachable without scrolling the panel.
    expect.soft(await id(page, 'bets').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
    await id(page, 'betFold').tap();
    await expect(id(page, 'betForm')).toBeHidden();
    await check(page, size, 'online-bet-folded');
    expect.soft(await clashes(), 'folded').toEqual([]);

    await watch(false);
    await expect(id(page, 'cheer')).toBeEnabled();
    await check(page, size, 'online-vote');
    expect.soft(await clashes(), 'ballot open').toEqual([]);

    await page.evaluate((names) => window.online!.feed({
      t: 'result', ranking: names.map((name, slot) => ({ place: slot + 1, slot, name, cls: 'warhammer', kills: 4 - slot, dealt: 480 - 90 * slot })),
    }), names);
    await check(page, size, 'online-result');
    // Back to a full view once the panels are gone.
    expect(await page.evaluate(() => document.querySelector('#game')!.getBoundingClientRect().width)).toBe(size.width);
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('the notch and the home bar stay clear @mobile', async ({ browser }) => {
  const { page, errors } = await phone(browser, SIZES[1]);
  await page.goto('/?manual=1&test=1');
  await expect.poll(() => page.evaluate(() => window.game?.ready === true)).toBe(true);
  // Chromium has no notch: the variables that hold env(safe-area-inset-*) are set by hand.
  await page.addStyleTag({ content: ':root{--sat:0px;--sar:47px;--sab:21px;--sal:47px}' });
  const outside = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#hud button, #hud [data-id="wave"], #hud [data-id="score"], #hud [data-id="specialName"]')]
    .filter((e) => e.checkVisibility())
    .map((e) => ({ e: e.dataset.act ?? e.dataset.id ?? e.textContent, r: e.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && (r.left < 47 || r.right > innerWidth - 47))
    .map(({ e }) => e));
  await page.evaluate(() => window.game!.step(2));
  expect(await outside()).toEqual([]);
  await page.screenshot({ path: `${DIR}/notch-title-844x390.png` });
  await page.evaluate(() => { window.game!.start('sword'); window.game!.step(120); });
  expect(await outside()).toEqual([]);
  await page.screenshot({ path: `${DIR}/notch-play-844x390.png` });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('a desktop under test keeps full quality @mobile', async ({ page }) => {
  await page.goto('/?manual=1&test=1');
  await expect.poll(() => page.evaluate(() => window.game?.ready === true)).toBe(true);
  await page.evaluate(() => window.game!.step(2));
  expect(await page.evaluate(() => window.game!.debug.info().low)).toBe(false);
  await expect(page.locator('input[data-id="performance"]').first()).not.toBeChecked();
});
