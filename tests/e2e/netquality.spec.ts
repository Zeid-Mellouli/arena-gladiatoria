// Browser sanity check under latency: both pages reach the real server through a delay of 50 ms
// each way (round trip 100 ms), order kept as on TCP.
import { expect, test, type Browser, type Page } from '@playwright/test';

// Pages opened by hand outlive their test and keep drawing: they would starve the next one.
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const SERVER = 'ws://localhost:8091';
const ONE_WAY = 50;

interface State {
  view: string; link: string; ping: number; room: string | null; roomId: string | null; countdown: number; correction: number;
  peers: { x: number; z: number }[];
}
const state = (page: Page): Promise<State> => page.evaluate(() => window.online!.state as State);

async function player(browser: Browser, name: string): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.routeWebSocket(/localhost:8091/, (ws) => {
    const server = ws.connectToServer();
    // A message still in the delay when its socket closes is lost, as on a real link.
    let open = true;
    ws.onMessage((m) => { setTimeout(() => { if (open) server.send(m); }, ONE_WAY); });
    server.onMessage((m) => { setTimeout(() => { if (open) ws.send(m); }, ONE_WAY); });
    ws.onClose(() => { open = false; void server.close(); });
    server.onClose(() => { open = false; void ws.close(); });
  });
  await page.goto(`/online.html?test=1&quality=low&server=${SERVER}`);
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
  await page.locator('[data-id="name"]').fill(name);
  await page.locator('[data-id="connect"]').click();
  await expect.poll(async () => (await state(page)).view).toBe('menu');
  return { page, errors };
}

test('two players see each other move with a 100 ms round trip @online', async ({ browser }) => {
  test.setTimeout(240_000);
  const a = await player(browser, 'Alba');
  const b = await player(browser, 'Brutus');
  await a.page.locator('[data-id="create"]').click();
  await expect.poll(async () => (await state(a.page)).room).not.toBeNull();
  await b.page.locator(`[data-id="join-${(await state(a.page)).roomId}"]`).click();
  await b.page.locator('[data-id="ready"]').click();
  await a.page.locator('[data-id="start"]').click();
  for (const p of [a.page, b.page]) await expect.poll(async () => (await state(p)).view, { timeout: 30_000 }).toBe('fight');
  await expect.poll(async () => (await state(a.page)).countdown, { timeout: 30_000 }).toBe(0);
  await expect.poll(async () => (await state(a.page)).ping, { timeout: 15_000 }).toBeGreaterThanOrEqual(ONE_WAY * 2);

  for (const [mover, watcher, slot] of [[a.page, b.page, 0], [b.page, a.page, 1]] as const) {
    const start = (await state(watcher)).peers[slot];
    // Toward the middle of the sand: nothing stands in the way for the first metres.
    await mover.evaluate(({ x, z }) => {
      const d = Math.hypot(x, z) || 1;
      window.online!.orders({ moveX: -x / d, moveZ: -z / d });
    }, start);
    const gone = async (page: Page): Promise<number> => {
      const p = (await state(page)).peers[slot];
      return Math.hypot(p.x - start.x, p.z - start.z);
    };
    await expect.poll(() => gone(mover), { timeout: 30_000, message: `own move of ${slot}, from ${start.x}, ${start.z}` }).toBeGreaterThan(1);
    await expect.poll(() => gone(watcher), { timeout: 30_000, message: `slot ${slot} seen by the other, from ${start.x}, ${start.z}` }).toBeGreaterThan(1);
    await mover.evaluate(() => window.online!.orders(null));
  }
  await a.page.screenshot({ path: 'docs/screenshots/online/latency.png' });
  // Software rendering gives uneven frames: only a jump would be a failure.
  console.log(`largest correction ${(await state(a.page)).correction.toFixed(2)} m, ${(await state(b.page)).correction.toFixed(2)} m`);
  expect((await state(a.page)).correction).toBeLessThan(2);

  await b.page.evaluate(() => window.online!.cut());
  await expect.poll(async () => (await state(b.page)).link, { timeout: 15_000 }).toBe('open');
  await expect.poll(async () => (await state(b.page)).view).toBe('fight');
  expect([...a.errors, ...b.errors]).toEqual([]);
});
