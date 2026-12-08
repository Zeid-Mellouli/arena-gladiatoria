// Real device profiles: iPhone 13 on WebKit, Pixel 7 on Chromium, portrait and landscape. Solo from
// the menu to the pause by finger; online lobby, room, then the stands of a real fight (bet, vote).
// One browser at a time, launched here. Pictures in docs/screenshots/devices/.
// A held finger: real CDP touches on Chromium; WebKit only taps, so its drag is a synthetic pointer.
import { devices, expect as base, test, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import { spawn } from 'node:child_process';
import { TestClient } from '../helpers/net-client';
import { canvasStats } from './helpers';

const DIR = 'docs/screenshots/devices';
const PORT = 8096;
const expect = base.configure({ timeout: 30_000 });

const PROFILES = [
  { tag: 'iphone-portrait', device: 'iPhone 13', engine: 'webkit' },
  { tag: 'iphone-landscape', device: 'iPhone 13 landscape', engine: 'webkit' },
  { tag: 'pixel-portrait', device: 'Pixel 7', engine: 'chromium' },
  { tag: 'pixel-landscape', device: 'Pixel 7 landscape', engine: 'chromium' },
] as const;
type Profile = (typeof PROFILES)[number];

const id = (page: Page, name: string) => page.locator(`[data-id="${name}"]`);

async function withPhone(playwright: PlaywrightWorkerArgs['playwright'], p: Profile, run: (page: Page, errors: string[]) => Promise<void>): Promise<void> {
  // WebKit refuses the Chromium flags of playwright.config.ts.
  const browser = await playwright[p.engine].launch(p.engine === 'webkit' ? { args: [], executablePath: undefined } : {});
  try {
    const { defaultBrowserType: _engine, ...profile } = devices[p.device];
    const context = await browser.newContext({ ...profile, locale: 'fr-FR', baseURL: 'http://localhost:4173' });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
    await run(page, errors);
    expect(errors, errors.join('\n')).toEqual([]);
  } finally {
    await browser.close();
  }
}

/** Off the screen, too small for a finger, zooming field, unreadable text, or a button under something. */
function faults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) found.push(`page scrolls sideways ${document.documentElement.scrollWidth}/${innerWidth}`);
    for (const e of document.querySelectorAll<HTMLElement>('#hud *')) {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const name = `${e.tagName.toLowerCase()} ${e.dataset.id ?? e.dataset.act ?? e.getAttribute('class')}`;
      if (!e.matches('.fill, .gauge *') && (r.left < -0.5 || r.right > innerWidth + 0.5)) found.push(`${name} sticks out ${Math.round(r.left)}..${Math.round(r.right)}`);
      if (e.matches('button, a, input:not([type=checkbox])') && (r.height < 43.5 || r.width < 43.5)) found.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (e.matches('input:not([type=checkbox]):not([type=range])') && parseFloat(getComputedStyle(e).fontSize) < 16) found.push(`${name} zooms`);
      const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (text && parseFloat(getComputedStyle(e).fontSize) < 11) found.push(`${name} unreadable ${getComputedStyle(e).fontSize}`);
      if (e.matches('button')) {
        // Only what is on screen now: the rest is reached by scrolling its panel.
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        let box = e.parentElement;
        while (box && getComputedStyle(box).overflowY === 'visible') box = box.parentElement;
        const clip = box?.getBoundingClientRect();
        if (y < 0 || y > innerHeight || (clip && (y < clip.top || y > clip.bottom))) continue;
        const top = document.elementFromPoint(x, y);
        if (top && !e.contains(top)) found.push(`${name} is under ${(top as HTMLElement).dataset.id ?? top.getAttribute('class') ?? top.tagName}`);
      }
    }
    return found;
  });
}

/** The stands' panels over each other (the result screen has its own layout). */
function overlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const shown = ['[data-id="fighters"]', '.col.right > .box:first-child', '.watchbar', '[data-id="bets"]', '[data-id="stands"]'].flatMap((s) => {
      const e = document.querySelector<HTMLElement>(`[data-screen="fight"] ${s}`);
      const r = e?.checkVisibility() ? e.getBoundingClientRect() : null;
      return r && r.width && r.height ? [{ s, r }] : [];
    });
    return shown.flatMap(({ s, r: a }, i) => shown.slice(i + 1)
      .filter(({ r: b }) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)
      .map((o) => `${s} over ${o.s} by ${Math.round(Math.min(a.bottom, o.r.bottom) - Math.max(a.top, o.r.top))} px`));
  });
}

async function check(page: Page, p: Profile, name: string): Promise<void> {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${DIR}/${p.tag}-${name}.png`, scale: 'css' });
  expect.soft([...await faults(page), ...await overlaps(page)], `${p.tag} ${name}`).toEqual([]);
}

interface Solo { screen: string; player: { x: number; action: string } }
const solo = (page: Page) => page.evaluate(() => window.game!.state as unknown as Solo);
const step = (page: Page, n: number) => page.evaluate((n) => window.game!.step(n), n);

/** Holds a finger on the stick, pushed to the right, while the game runs `n` steps. */
async function drag(page: Page, p: Profile, n: number): Promise<void> {
  const box = (await id(page, 'touchStick').boundingBox())!;
  const x = box.x + box.width / 2 + 50, y = box.y + box.height / 2;
  if (p.engine === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x, y }] });
    await step(page, n);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    const finger = { pointerId: 11, pointerType: 'touch', clientX: x, clientY: y, bubbles: true };
    await id(page, 'touchStick').dispatchEvent('pointerdown', finger);
    await step(page, n);
    await id(page, 'touchStick').dispatchEvent('pointerup', finger);
  }
}

for (const p of PROFILES) {
  test(`${p.tag}: solo from the menu to the pause, by finger @devices`, async ({ playwright }) => {
    test.setTimeout(240_000);
    await withPhone(playwright, p, async (page) => {
      await page.goto('/?manual=1&test=1');
      await expect.poll(() => page.evaluate(() => window.game?.ready === true), { timeout: 60_000 }).toBe(true);
      await step(page, 2);
      await check(page, p, 'solo-menu');
      await page.locator('[data-act="start"]').tap();
      await step(page, 2);
      await expect(id(page, 'select')).toBeVisible();
      await check(page, p, 'solo-select');
      await id(page, 'select').locator('[data-class="0"]').tap();
      await step(page, 2);
      expect((await solo(page)).screen).toBe('play');
      await page.evaluate(() => window.game!.god(true));
      await expect(id(page, 'touchStick')).toBeVisible();

      const from = (await solo(page)).player.x;
      await drag(page, p, 30);
      expect((await solo(page)).player.x - from).toBeGreaterThan(1);
      await step(page, 30);
      await id(page, 'touchAttack').tap();
      await step(page, 2);
      expect((await solo(page)).player.action).toBe('attack');
      await step(page, 200);
      const picture = await canvasStats(page);
      expect(picture.uniqueColors, 'the arena is drawn').toBeGreaterThan(40);
      await check(page, p, 'solo-play');

      await id(page, 'touchPause').tap();
      await step(page, 2);
      expect((await solo(page)).screen).toBe('pause');
      await check(page, p, 'solo-pause');
      await page.locator('[data-id="pause"] [data-act="resume"]').tap();
      await step(page, 2);
      expect((await solo(page)).screen).toBe('play');
    });
  });

  test(`${p.tag}: online lobby, room, stands, bet and vote @devices`, async ({ playwright }) => {
    test.setTimeout(300_000);
    // Built by the web server of playwright.config.ts.
    const server = spawn(process.execPath, ['dist-server/main.js'], { env: { ...process.env, PORT: String(PORT), SEED: '7', BET_COUNTDOWN: '30', BET_OPEN: '2', VOTE_PERIOD: '45', VOTE_OPEN: '40' } });
    const clients: TestClient[] = [];
    try {
      await new Promise<void>((resolve, reject) => { server.stdout.once('data', () => resolve()); server.once('exit', () => reject(new Error('server stopped'))); });
      await withPhone(playwright, p, async (page) => {
        await page.goto(`/online.html?test=1&server=ws://localhost:${PORT}`);
        await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
        await id(page, 'name').fill('Spectatrix');
        await id(page, 'connect').tap();
        await expect(id(page, 'create')).toBeVisible();
        await check(page, p, 'online-lobby');

        // A room of its own, then out of it.
        await id(page, 'create').tap();
        await expect(id(page, 'roomCode')).toBeVisible();
        await check(page, p, 'online-room');
        await id(page, 'leave').tap();
        await expect(id(page, 'create')).toBeVisible();

        for (const name of ['Alba', 'Maximilianus16c']) clients.push(await TestClient.open(PORT, name));
        const [host, other] = clients;
        host.send({ t: 'create' });
        const room = await host.wait('room');
        other.send({ t: 'join', code: room.code });
        other.send({ t: 'ready', ready: true });
        await id(page, 'refresh').tap();
        await id(page, `watch-${room.id}`).tap();
        await expect(id(page, 'betBalance')).toBeVisible();
        host.send({ t: 'start' });

        await expect(id(page, 'betForm')).toBeVisible();
        await check(page, p, 'online-bet');
        await id(page, 'betOn-0').tap();
        await id(page, 'stake-25').tap();
        await id(page, 'betPlace').tap();
        await expect(id(page, 'betStatus')).toHaveText('Ta mise : 25 sur Alba');

        await expect(id(page, 'vote-lion')).toBeEnabled({ timeout: 90_000 });
        await check(page, p, 'online-vote');
        await id(page, 'vote-lion').tap();
        await expect(id(page, 'voteStatus')).toContainText('Ton choix : Lion');
        await id(page, 'cheer').tap();
        await check(page, p, 'online-voted');

        other.send({ t: 'leave' });
        await expect(id(page, 'betStatus')).toContainText('Gagné');
        await check(page, p, 'online-result');
      });
    } finally {
      for (const c of clients) c.close();
      server.kill();
    }
  });
}
