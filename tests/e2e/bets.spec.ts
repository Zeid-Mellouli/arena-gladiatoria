// The stands' bets (virtual points), against a server of its own (port 8095, long countdown):
// stake before the fight, one bet only, the window closes, the result, the notice in both languages,
// and a small screen where no panel covers another.
import { expect as base, test, type Browser, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { TestClient } from '../helpers/net-client';

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const PORT = 8095;
const DIR = 'docs/screenshots/bets';
const SMALL = { width: 640, height: 360 };
const FULL = { width: 1280, height: 720 };
const NOTICE_FR = 'Points virtuels sans valeur réelle, aucun argent, aucun gain échangeable.';
const NOTICE_EN = 'Virtual points with no real value, no money, no redeemable winnings.';
const expect = base.configure({ timeout: 30_000 });

async function shot(page: Page, name: string): Promise<void> {
  await page.setViewportSize(FULL);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${DIR}/${name}.png` });
  await page.setViewportSize(SMALL);
}

interface State { view: string; watching: string; countdown: number }
const state = (page: Page): Promise<State> => page.evaluate(() => window.online!.state as State);
const id = (page: Page, name: string) => page.locator(`[data-id="${name}"]`);

async function open(browser: Browser, name: string, locale: string, port = PORT): Promise<{ page: Page; errors: string[]; bets: string[] }> {
  const context = await browser.newContext({ viewport: SMALL, locale });
  const page = await context.newPage();
  const errors: string[] = [];
  const bets: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('websocket', (ws) => ws.on('framesent', (f) => { if (String(f.payload).includes('"t":"bet"')) bets.push(String(f.payload)); }));
  await page.goto(`/online.html?test=1&quality=low&server=ws://localhost:${port}`);
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
  await id(page, 'name').fill(name);
  await id(page, 'connect').click();
  await expect.poll(async () => (await state(page)).view).toBe('menu');
  return { page, errors, bets };
}

/** The visible panels among these that overlap each other, or leave the screen. */
async function clashes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const boxes = ['.col.left > .box:first-child', '.watchbar', '.col.right > .box:first-child', '[data-id="bets"]', '[data-id="stands"]']
      .map((s) => ({ s, r: document.querySelector(`[data-screen="fight"] ${s}`)?.getBoundingClientRect() }))
      .filter((b) => b.r && b.r.width > 0 && b.r.height > 0);
    const found: string[] = [];
    boxes.forEach((a, i) => {
      const p = a.r!;
      if (p.left < 0 || p.top < 0 || p.right > innerWidth + 0.5 || p.bottom > innerHeight + 0.5) found.push(`${a.s} leaves the screen`);
      for (const b of boxes.slice(i + 1)) {
        const q = b.r!;
        if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) found.push(`${a.s} over ${b.s}`);
      }
    });
    return found;
  });
}

/** Buttons of the betting panel and the watch bar smaller than a finger. */
const tooSmall = (page: Page): Promise<string[]> => page.evaluate(() =>
  [...document.querySelectorAll<HTMLElement>('[data-id="bets"] button, .watchbar button')]
    .filter((b) => b.offsetParent && (b.offsetWidth < 44 || b.offsetHeight < 44))
    .map((b) => `${b.dataset.id} ${b.offsetWidth}x${b.offsetHeight}`));

test('the stands bet before the fight and see how it ends @online', async ({ browser }) => {
  test.setTimeout(420_000);
  // Built by the web server of playwright.config.ts.
  const server = spawn(process.execPath, ['dist-server/main.js'], { env: { ...process.env, PORT: String(PORT), SEED: '7', BET_COUNTDOWN: '45', BET_OPEN: '2' } });
  const clients: TestClient[] = [];
  try {
    await new Promise<void>((resolve, reject) => { server.stdout.once('data', () => resolve()); server.once('exit', () => reject(new Error('server stopped'))); });
    for (const name of ['Alba', 'Brutus', 'Cassia']) clients.push(await TestClient.open(PORT, name));
    const [host, ...others] = clients;
    host.send({ t: 'create' });
    const room = await host.wait('room');
    for (const c of others) {
      c.send({ t: 'join', code: room.code });
      c.send({ t: 'ready', ready: true });
    }

    const fr = await open(browser, 'Spectatrix', 'fr-FR');
    const en = await open(browser, 'Watcher', 'en-US');
    for (const s of [fr, en]) {
      await id(s.page, 'refresh').click();
      await id(s.page, `watch-${room.id}`).click();
      await expect(id(s.page, 'betBalance')).toBeVisible();
    }
    await expect(id(fr.page, 'betStatus')).toContainText('au lancement du combat');
    await expect(id(fr.page, 'betNotice')).toHaveText(NOTICE_FR);
    await expect(id(en.page, 'betNotice')).toHaveText(NOTICE_EN);

    host.send({ t: 'start' });
    for (const s of [fr, en]) await expect(id(s.page, 'betForm')).toBeVisible();
    await expect(id(fr.page, 'betBalance')).toHaveText('Solde : 100');
    await expect(id(fr.page, 'betOdds')).toHaveText('Cote x3');
    await expect(id(fr.page, 'betTimer')).toContainText(/Reste \d+ s/);
    await expect(id(fr.page, 'betNotice')).toBeVisible();
    await expect(id(fr.page, 'cheer')).toBeDisabled();
    await expect(id(fr.page, 'betPlace')).toBeDisabled();
    expect(await clashes(fr.page)).toEqual([]);
    expect(await tooSmall(fr.page)).toEqual([]);

    // Spectatrix backs Alba (slot 0), Watcher backs Brutus.
    await id(fr.page, 'betOn-0').click();
    await id(fr.page, 'stake-25').click();
    await expect(id(fr.page, 'betOn-0')).toHaveAttribute('aria-pressed', 'true');
    await shot(fr.page, 'countdown-fr');
    // Two clicks in a row send one bet only.
    await id(fr.page, 'betPlace').evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
    await expect(id(fr.page, 'betStatus')).toHaveText('Ta mise : 25 sur Alba');
    await expect(id(fr.page, 'betBalance')).toHaveText('Solde : 75');
    await expect(id(fr.page, 'betForm')).toBeHidden();
    expect(fr.bets).toHaveLength(1);

    await id(en.page, 'betOn-1').click();
    await id(en.page, 'stake-10').click();
    await id(en.page, 'betPlace').click();
    await expect(id(en.page, 'betStatus')).toHaveText('Your stake: 10 on Brutus');
    await expect(id(en.page, 'betNotice')).toHaveText(NOTICE_EN);
    await shot(fr.page, 'placed');

    // The window closes; the panel stays small, the cheers open, the ranking folds out.
    await expect(id(fr.page, 'betTimer')).toHaveText('', { timeout: 90_000 });
    await expect(id(fr.page, 'betForm')).toBeHidden();
    await expect(id(fr.page, 'cheer')).toBeEnabled();
    await expect(id(fr.page, 'betNotice')).toBeVisible();
    await expect(id(fr.page, 'betTop')).toBeHidden();
    expect(await clashes(fr.page)).toEqual([]);
    await id(fr.page, 'betTopToggle').click();
    await expect(id(fr.page, 'betTop')).toContainText('Watcher · 90');
    expect(await clashes(fr.page)).toEqual([]);
    expect(await tooSmall(fr.page)).toEqual([]);
    await id(fr.page, 'betTopToggle').click();

    // The two others leave: Alba wins.
    for (const c of others) c.send({ t: 'leave' });
    for (const s of [fr, en]) await expect.poll(async () => (await state(s.page)).view).toBe('result');
    await expect(id(fr.page, 'betStatus')).toHaveText('Gagné : +75 points (pari sur Alba)');
    await expect(id(fr.page, 'betBalance')).toHaveText('Solde : 150');
    await expect(id(fr.page, 'betNotice')).toHaveText(NOTICE_FR);
    await expect(id(en.page, 'betStatus')).toHaveText('Lost: 10 points staked on Brutus');
    await expect(id(en.page, 'betBalance')).toHaveText('Balance: 90');
    await expect(id(en.page, 'betNotice')).toHaveText(NOTICE_EN);
    await shot(en.page, 'result-en');
    for (const s of [fr, en]) expect(s.errors, s.errors.join('\n')).toEqual([]);
  } finally {
    for (const c of clients) c.close();
    server.kill();
  }
});

test('on a small screen the betting panel covers neither the stands nor the watch bar @online', async ({ browser }) => {
  test.setTimeout(180_000);
  const { page, errors } = await open(browser, 'Spectatrix', 'fr-FR', 8091);
  // Fed by hand: five gladiators, the largest room, a ballot open and the longest lists.
  const feed = (open: boolean) => page.evaluate((open) => {
    const send = window.online!.feed;
    const players = ['Alba', 'Brutus', 'Cassia', 'Maximilianus16c', 'Livia'].map((name, slot) => ({ slot, name, cls: 'sword' as const }));
    send({ t: 'watching', id: '0badcafe', host: 'Maximilianus16c', private: false, phase: 'fight', players });
    send({
      t: 'snap', k: 6, cd: open ? 9 : 0, ack: 0, you: null, ps: players.map((p) => [p.slot, -4 + 2 * p.slot, 0, 0, 100, 'idle' as const, 0, 0, 0, 0, 0, 0, 0]),
      ev: [], beast: null, crowd: 75, vote: { id: 1, open: !open, left: 9, options: ['lion', 'tiger', 'elephant', 'nothing'], tally: [1, 0, 3, 0], last: null },
    });
    send({
      t: 'bets', balance: 1000, open, left: open ? 12 : 0, odds: 5, min: 1, max: 500, bet: null,
      result: null, top: players.map((p) => ({ name: p.name, tokens: 100, you: p.slot === 0 })),
    });
  }, open);
  for (const open of [true, false]) {
    await feed(open);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${DIR}/small-${open ? 'open' : 'closed'}.png` });
    expect(await clashes(page), `window open: ${open}`).toEqual([]);
    expect(await tooSmall(page)).toEqual([]);
  }
  // And on a large screen, window open.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await feed(true);
  await page.waitForTimeout(1000);
  expect(await clashes(page), '1920x1080').toEqual([]);
  await page.screenshot({ path: `${DIR}/large-open.png` });
  expect(errors, errors.join('\n')).toEqual([]);
});
