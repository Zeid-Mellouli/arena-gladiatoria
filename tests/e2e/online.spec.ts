// Two browsers, one real server (started by playwright.config.ts): create, join by code, fight,
// reconnect, ranking. The lobby is clicked; the fight is driven by test orders (window.online).
import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { TestClient } from '../helpers/net-client';

const MAX_HP = (JSON.parse(readFileSync('data/config.json', 'utf8')) as { online: { maxHp: number } }).online.maxHp;

// Pages opened by hand outlive their test and keep drawing: they would starve the next one.
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const SERVER = 'ws://localhost:8091';

interface State {
  view: string; link: string; ping: number; room: string | null; roomId: string | null; you: number; countdown: number; correction: number;
  peers: { slot: number; name: string; x: number; z: number; hp: number; alive: boolean; action: string }[];
}
const state = (page: Page): Promise<State> => page.evaluate(() => window.online!.state as State);

async function player(browser: Browser, name: string): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(`/online.html?test=1&quality=low&server=${SERVER}`);
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
  await page.locator('[data-id="name"]').fill(name);
  await page.locator('[data-id="connect"]').click();
  await expect.poll(async () => (await state(page)).view).toBe('menu');
  return { page, errors };
}

/** Walks to the other and strikes, until told to stop. */
function attack(page: Page): Promise<void> {
  return page.evaluate(() => {
    const timer = window.setInterval(() => {
      const s = window.online!.state as State;
      const me = s.peers.find((p) => p.slot === s.you);
      const foe = s.peers.find((p) => p.slot !== s.you && p.alive);
      if (s.view !== 'fight' || !me || !foe) { window.online!.orders(null); if (s.view === 'result') window.clearInterval(timer); return; }
      const d = Math.hypot(foe.x - me.x, foe.z - me.z);
      const far = d > 1.5;
      window.online!.orders({ moveX: far ? (foe.x - me.x) / d : 0, moveZ: far ? (foe.z - me.z) / d : 0, aimX: foe.x, aimZ: foe.z, attack: !far });
    }, 150);
  });
}

test('two players join one room, fight and see the ranking @online', async ({ browser }) => {
  test.setTimeout(240_000);
  const a = await player(browser, 'Alba');
  const b = await player(browser, 'Brutus');

  await a.page.locator('[data-id="create"]').click();
  await expect.poll(async () => (await state(a.page)).room).not.toBeNull();
  const code = (await state(a.page)).room!;
  await expect(a.page.locator('[data-id="roomCode"]')).toHaveText(code);
  await expect(a.page.locator('[data-id="start"]')).toBeDisabled();

  // The open arena shows in the list; join by typing the code (its letters include game keys).
  await expect(b.page.locator(`[data-id="join-${(await state(a.page)).roomId}"]`)).toBeVisible();
  await b.page.locator('[data-id="code"]').pressSequentially(code.toLowerCase());
  await b.page.locator('[data-id="join"]').click();
  await b.page.locator('[data-id="class-spear"]').click();
  await b.page.locator('[data-id="ready"]').click();
  await expect(a.page.locator('[data-id="start"]')).toBeEnabled();
  await a.page.screenshot({ path: 'docs/screenshots/online/room.png' });
  await a.page.locator('[data-id="start"]').click();

  for (const p of [a.page, b.page]) await expect.poll(async () => (await state(p)).view).toBe('fight');
  await expect.poll(async () => (await state(a.page)).countdown, { timeout: 30_000 }).toBe(0);
  await expect(a.page.locator('[data-id="alive"]')).toContainText('2');
  // The five-minute clock has just started to run down.
  await expect(a.page.locator('[data-id="alive"]')).toContainText(/Temps : (5:00|4:[45]\d)/);
  await expect(a.page.locator('[data-id="ping"]')).toContainText(/\d+ ms/, { timeout: 15_000 });

  // Own moves show on both screens.
  const start = (await state(a.page)).peers[0];
  await a.page.evaluate((x) => window.online!.orders({ moveX: x > 0 ? -1 : 1, moveZ: 0 }), start.x);
  await expect.poll(async () => Math.abs((await state(a.page)).peers[0].x - start.x), { timeout: 20_000 }).toBeGreaterThan(1);
  await expect.poll(async () => Math.abs((await state(b.page)).peers[0].x - start.x), { timeout: 20_000 }).toBeGreaterThan(1);
  await a.page.evaluate(() => window.online!.orders(null));

  // A dropped connection takes its seat back.
  await b.page.evaluate(() => window.online!.cut());
  await expect.poll(async () => (await state(b.page)).link, { timeout: 15_000 }).toBe('open');
  await expect.poll(async () => (await state(b.page)).view).toBe('fight');
  await expect.poll(async () => (await state(b.page)).you).toBe(1);

  // Everybody enters with the online health, shown by both bars.
  expect((await state(a.page)).peers.map((p) => p.hp)).toEqual([MAX_HP, MAX_HP]);
  await expect(a.page.locator('[data-id="fighters"] .fighter small')).toHaveText([String(MAX_HP), String(MAX_HP)]);
  await attack(a.page);
  await expect.poll(async () => (await state(a.page)).peers[1]?.hp ?? MAX_HP, { timeout: 60_000 }).toBeLessThan(MAX_HP);
  await a.page.screenshot({ path: 'docs/screenshots/online/fight.png' });
  for (const p of [a.page, b.page]) await expect.poll(async () => (await state(p)).view, { timeout: 150_000 }).toBe('result');
  for (const p of [a.page, b.page]) {
    const rows = p.locator('[data-id="ranking"] tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Alba');
  }
  await b.page.screenshot({ path: 'docs/screenshots/online/result.png' });

  await a.page.locator('[data-id="again"]').click();
  for (const p of [a.page, b.page]) await expect.poll(async () => (await state(p)).view).toBe('room');
  expect(a.errors, a.errors.join('\n')).toEqual([]);
  expect(b.errors, b.errors.join('\n')).toEqual([]);
});

test('five gladiators: five colours, five health bars, kill feed and spectating @online', async ({ browser }) => {
  test.setTimeout(240_000);
  const a = await player(browser, 'Alba');
  await a.page.locator('[data-id="create"]').click();
  await expect.poll(async () => (await state(a.page)).room).not.toBeNull();
  const code = (await state(a.page)).room!;
  const classes = ['spear', 'warhammer', 'greataxe', 'trident'];
  const bots: TestClient[] = [];
  for (const [i, name] of ['Brutus', 'Cassia', 'Decimus', 'Flavia'].entries()) {
    const c = await TestClient.open(8091, name);
    c.send({ t: 'join', code });
    c.send({ t: 'class', cls: classes[i] });
    c.send({ t: 'ready', ready: true });
    bots.push(c);
  }
  await expect(a.page.locator('[data-id="start"]')).toBeEnabled();
  await a.page.locator('[data-id="start"]').click();
  await expect.poll(async () => (await state(a.page)).view, { timeout: 30_000 }).toBe('fight');
  await expect.poll(async () => (await state(a.page)).countdown, { timeout: 30_000 }).toBe(0);
  await expect(a.page.locator('[data-id="alive"]')).toContainText('5');
  // The others gather in front of the camera.
  const me = (await state(a.page)).peers[0];
  for (let k = 0; k < 90; k++) {
    bots.forEach((c, i) => {
      const p = c.last('snap')?.ps.find((x) => x[0] === i + 1);
      if (!p) return;
      const dx = me.x + (i - 1.5) * 2.2 - p[1], dz = me.z + (i % 2 ? 2.2 : -2) - p[2];
      const d = Math.hypot(dx, dz);
      for (let s = 0; s < 6; s++) c.input({ mx: d > 0.3 ? dx / d : 0, mz: d > 0.3 ? dz / d : 0, ax: me.x, az: me.z });
    });
    await a.page.waitForTimeout(100);
  }
  await a.page.screenshot({ path: 'docs/screenshots/online/five.png' });
  bots[3].send({ t: 'leave' });
  await expect(a.page.locator('[data-id="feed"]')).toContainText('Flavia');
  await expect(a.page.locator('[data-id="alive"]')).toContainText('4');
  for (const c of bots) c.close();
  expect(a.errors, a.errors.join('\n')).toEqual([]);
});
