// Private rooms, against a server of its own (port 8094): the padlock, the secret code, and the
// stands that watch without it and never receive it.
import { expect as base, test, type Browser, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { TestClient } from '../helpers/net-client';

// Pages opened by hand outlive their test and keep drawing: they would starve the next one.
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const PORT = 8094;
const DIR = 'docs/screenshots/private';
// Pages stay small to draw fast, and take their full size for the pictures.
const SMALL = { width: 640, height: 360 };
const FULL = { width: 1280, height: 720 };
async function shot(page: Page, name: string): Promise<void> {
  await page.setViewportSize(FULL);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${DIR}/${name}.png` });
  await page.setViewportSize(SMALL);
}
const expect = base.configure({ timeout: 30_000 });

interface State { view: string; room: string | null; roomId: string | null; watching: string }
const state = (page: Page): Promise<State> => page.evaluate(() => window.online!.state as State);
const id = (page: Page, name: string) => page.locator(`[data-id="${name}"]`);

async function open(browser: Browser, name: string): Promise<{ page: Page; errors: string[]; received: string[] }> {
  const context = await browser.newContext({ viewport: SMALL, locale: 'fr-FR' });
  const page = await context.newPage();
  const errors: string[] = [];
  const received: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('websocket', (ws) => ws.on('framereceived', (f) => received.push(String(f.payload))));
  await page.goto(`/online.html?test=1&quality=low&server=ws://localhost:${PORT}`);
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
  await id(page, 'name').fill(name);
  await id(page, 'connect').click();
  await expect.poll(async () => (await state(page)).view).toBe('menu');
  return { page, errors, received };
}

test('a private room: padlock, wrong and right code, a spectator who never learns it @online', async ({ browser }) => {
  test.setTimeout(300_000);
  // Built by the web server of playwright.config.ts.
  const server = spawn(process.execPath, ['dist-server/main.js'], { env: { ...process.env, PORT: String(PORT), SEED: '7' } });
  const clients: TestClient[] = [];
  try {
    await new Promise<void>((resolve, reject) => { server.stdout.once('data', () => resolve()); server.once('exit', () => reject(new Error('server stopped'))); });
    // A public arena next to the private one, to tell them apart.
    const open2 = await TestClient.open(PORT, 'Cassia');
    clients.push(open2);
    open2.send({ t: 'create' });
    const publicId = (await open2.wait('room')).id;

    const a = await open(browser, 'Alba');
    const b = await open(browser, 'Brutus');
    const s = await open(browser, 'Spectatrix');

    await expect(id(a.page, 'public')).toHaveAttribute('aria-pressed', 'true');
    await id(a.page, 'private').click();
    await expect(id(a.page, 'private')).toHaveAttribute('aria-pressed', 'true');
    await expect(id(a.page, 'visibilityHint')).toContainText('code secret');
    await shot(a.page, 'create');
    await id(a.page, 'create').click();
    await expect.poll(async () => (await state(a.page)).room).not.toBeNull();
    const code = (await state(a.page)).room!;
    const arena = (await state(a.page)).roomId!;
    await expect(id(a.page, 'roomCode')).toHaveText(code);
    await expect(id(a.page, 'roomKind')).toContainText('partage ce code secret');

    // Another player: the padlock is on the private room only.
    const row = (list: string, join: string) => id(b.page, list).locator('.row', { has: b.page.locator(`[data-id="${join}"]`) });
    const padlock = { name: 'Salle privée' };
    await expect(row('rooms', `join-${arena}`).getByRole('img', padlock)).toBeVisible();
    await expect(row('fights', `watch-${arena}`).getByRole('img', padlock)).toBeVisible();
    await expect(row('rooms', `join-${publicId}`)).toBeVisible();
    await expect(row('rooms', `join-${publicId}`).getByRole('img', padlock)).toHaveCount(0);
    await shot(b.page, 'list');

    // Its join button asks for the code. A malformed one, then a wrong one.
    await id(b.page, `join-${arena}`).click();
    await expect(id(b.page, 'privateCode')).toBeFocused();
    await id(b.page, 'privateCode').fill('AB');
    await id(b.page, 'privateJoin').click();
    await expect(id(b.page, 'privateError')).toContainText('5 lettres');
    const wrong = code === 'AAAAA' ? 'BBBBB' : 'AAAAA';
    await id(b.page, 'privateCode').fill(wrong);
    await id(b.page, 'privateCode').press('Enter');
    await expect(id(b.page, 'privateError')).toHaveText('Aucune salle avec ce code.');
    expect((await state(b.page)).view).toBe('menu');
    await shot(b.page, 'code');
    await id(b.page, 'privateCancel').click();
    await expect(id(b.page, 'privateCode')).toBeHidden();
    await id(b.page, `join-${arena}`).click();
    await id(b.page, 'privateCode').fill(code.toLowerCase());
    await id(b.page, 'privateJoin').click();
    await expect.poll(async () => (await state(b.page)).view).toBe('room');
    await expect(id(b.page, 'roomCode')).toHaveText(code);
    await expect(id(b.page, 'privateCode')).toBeHidden();

    // The stands: no code asked, the lobby with its players, then out and in again.
    await id(s.page, `watch-${arena}`).click();
    await expect.poll(async () => (await state(s.page)).view).toBe('stand');
    await expect(id(s.page, 'standPlayers')).toContainText('Alba');
    await expect(id(s.page, 'standPlayers')).toContainText('Brutus');
    await shot(s.page, 'spectator');
    await id(s.page, 'standLeave').click();
    await expect.poll(async () => (await state(s.page)).view).toBe('menu');
    await expect(id(s.page, 'error')).toHaveText('');
    await id(s.page, `watch-${arena}`).click();
    await expect.poll(async () => (await state(s.page)).watching).toBe(arena);

    // The fight takes the waiting screen's place by itself.
    await id(b.page, 'ready').click();
    await expect(id(a.page, 'start')).toBeEnabled();
    await id(a.page, 'start').click();
    await expect.poll(async () => (await state(s.page)).view).toBe('fight');
    await expect(id(s.page, 'watching')).toContainText('Alba');
    await expect(id(s.page, 'standPlayers')).toBeHidden();
    // A watched fight starts with the betting countdown, longer than the usual 3 s.
    await expect.poll(async () => (await s.page.evaluate(() => window.online!.state as { countdown: number })).countdown).toBeGreaterThan(3);
    await s.page.screenshot({ path: `${DIR}/countdown.png` });
    await expect.poll(async () => (await a.page.evaluate(() => window.online!.state as { countdown: number })).countdown, { timeout: 60_000 }).toBe(0);

    expect(await s.page.content()).not.toContain(code);
    expect((await state(s.page)).room).toBeNull();
    expect(s.received.some((m) => m.includes('"watching"'))).toBe(true);
    expect(s.received.filter((m) => m.includes(code))).toEqual([]);
    for (const p of [a, b, s]) expect(p.errors, p.errors.join('\n')).toEqual([]);
  } finally {
    for (const c of clients) c.close();
    server.kill();
  }
});
