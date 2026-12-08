// The stands, against a real server of its own (port 8092, short ballot clocks): watch a running
// fight, be eliminated, vote a beast in, cheer, come back after a drop, and leave.
import { expect as base, test, type Browser, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { TestClient } from '../helpers/net-client';

// Pages opened by hand outlive their test and keep drawing: they would starve the next one.
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const PORT = 8092;
const DIR = 'docs/screenshots/spectator';
// Pages stay small to draw fast, and take their full size for the pictures.
const SMALL = { width: 640, height: 360 };
const FULL = { width: 1280, height: 720 };
async function shot(page: Page, name: string): Promise<void> {
  await page.setViewportSize(FULL);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${DIR}/${name}.png` });
  await page.setViewportSize(SMALL);
}
// Three pages drawn in software share one machine: each answers slowly.
const expect = base.configure({ timeout: 30_000 });

interface State {
  view: string; link: string; room: string | null; roomId: string | null; you: number; watching: string; countdown: number; crowd: number;
  camera: number[];
  vote: { open: boolean; left: number; tally: number[]; last: { choice: string | null } | null } | null;
  beast: { kind: string; action: string } | null;
  peers: { slot: number; x: number; z: number; alive: boolean }[];
}
const state = (page: Page): Promise<State> => page.evaluate(() => window.online!.state as State);
const id = (page: Page, name: string) => page.locator(`[data-id="${name}"]`);

async function open(browser: Browser, name: string, port = PORT): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport: SMALL });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(`/online.html?test=1&quality=low&server=ws://localhost:${port}`);
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
  await id(page, 'name').fill(name);
  await id(page, 'connect').click();
  await expect.poll(async () => (await state(page)).view).toBe('menu');
  return { page, errors };
}

test('spectators and a fallen gladiator vote a beast into a running fight @online', async ({ browser }) => {
  test.setTimeout(420_000);
  // Built by the web server of playwright.config.ts.
  const server = spawn(process.execPath, ['dist-server/main.js'], { env: { ...process.env, PORT: String(PORT), SEED: '7', VOTE_PERIOD: '45', VOTE_OPEN: '40' } });
  const clients: TestClient[] = [];
  try {
    await new Promise<void>((resolve, reject) => { server.stdout.once('data', () => resolve()); server.once('exit', () => reject(new Error('server stopped'))); });
    const a = await open(browser, 'Alba');
    const b = await open(browser, 'Brutus');
    const s = await open(browser, 'Spectatrix');
    await expect(id(s.page, 'fights')).toContainText('Aucun combat');

    await id(a.page, 'create').click();
    await expect.poll(async () => (await state(a.page)).room).not.toBeNull();
    const code = (await state(a.page)).room!;
    const arena = (await state(a.page)).roomId!;
    await id(b.page, `join-${arena}`).click();
    await id(b.page, 'ready').click();
    // A third gladiator, so that the first death does not end the fight.
    const third = await TestClient.open(PORT, 'Cassia');
    clients.push(third);
    third.send({ t: 'join', code });
    third.send({ t: 'ready', ready: true });
    await expect(id(a.page, 'start')).toBeEnabled();
    await id(a.page, 'start').click();

    await expect(id(s.page, `watch-${arena}`)).toBeVisible({ timeout: 30_000 });
    await id(s.page, 'refresh').click();
    await shot(s.page, 'menu');
    await id(s.page, `watch-${arena}`).click();
    await expect.poll(async () => (await state(s.page)).watching).toBe(arena);
    await expect(id(s.page, 'watching')).toContainText('Alba');
    const others: TestClient[] = [];
    for (const name of ['Livia', 'Marcus']) {
      const c = await TestClient.open(PORT, name);
      clients.push(c);
      others.push(c);
      c.send({ t: 'watch', id: arena });
      await c.wait('watching');
    }

    // Alba walks to Brutus and strikes until he falls.
    await expect.poll(async () => (await state(a.page)).countdown, { timeout: 30_000 }).toBe(0);
    await expect(id(a.page, 'stands')).toBeHidden();
    await a.page.evaluate(() => {
      const timer = window.setInterval(() => {
        const st = window.online!.state as State;
        const me = st.peers.find((p) => p.slot === st.you);
        const foe = st.peers.find((p) => p.slot === 1);
        if (!me || !foe?.alive) { window.online!.orders(null); window.clearInterval(timer); return; }
        const d = Math.hypot(foe.x - me.x, foe.z - me.z);
        const far = d > 1.5;
        window.online!.orders({ moveX: far ? (foe.x - me.x) / d : 0, moveZ: far ? (foe.z - me.z) / d : 0, aimX: foe.x, aimZ: foe.z, attack: !far });
      }, 150);
    });
    await expect(id(b.page, 'note')).toContainText('éliminé', { timeout: 90_000 });
    await expect(id(b.page, 'cheer')).toBeVisible();
    await expect(id(a.page, 'stands')).toBeHidden();

    // The spectator's view does not move.
    const before = (await state(s.page)).camera;
    await s.page.waitForTimeout(1500);
    const after = (await state(s.page)).camera;
    after.forEach((v, i) => expect(Math.abs(v - before[i])).toBeLessThan(0.05));

    // (Before any beast, which could end the fight.) A dropped connection comes back to the same fight.
    await s.page.evaluate(() => window.online!.cut());
    await expect.poll(async () => (await state(s.page)).link, { timeout: 15_000 }).toBe('open');
    await expect.poll(async () => (await state(s.page)).watching, { timeout: 15_000 }).toBe(arena);
    await expect(id(s.page, 'stands')).toBeVisible();

    // A fresh ballot with time to spare.
    await expect.poll(async () => { const v = (await state(s.page)).vote; return v?.open ? v.left : 0; }, { timeout: 90_000, intervals: [500] }).toBeGreaterThan(25);
    await id(s.page, 'vote-lion').click();
    await expect(id(s.page, 'voteStatus')).toContainText('Ton choix : Lion');
    await expect(id(s.page, 'vote-lion')).toBeDisabled();
    await id(b.page, 'vote-lion').click();
    await expect(id(b.page, 'voteStatus')).toContainText('Ton choix : Lion');
    for (const [i, c] of others.entries()) {
      const ballot = c.last('snap')!.vote!.id;
      c.send({ t: 'vote', ballot, option: i === 0 ? 'lion' : 'nothing' });
      await c.wait('voted');
    }
    await expect(id(s.page, 'vote-lion')).toContainText('Lion · 3');
    await expect(id(s.page, 'vote-nothing')).toContainText('Rien · 1');
    await expect(id(s.page, 'vote-elephant')).toBeHidden();
    await id(s.page, 'cheer').click();
    await id(b.page, 'cheer').click();
    for (const c of others) c.send({ t: 'cheer' });
    await expect.poll(async () => (await state(s.page)).crowd).toBeGreaterThan(5);
    await shot(s.page, 'vote');
    await shot(b.page, 'eliminated');

    await expect(id(s.page, 'voteTitle')).toContainText('un lion entre', { timeout: 60_000 });
    await expect.poll(async () => (await state(s.page)).beast?.kind).toBe('lion');
    await expect(id(s.page, 'voteStatus')).toContainText('Une bête est dans');
    await shot(s.page, 'beast');

    // The last opponent leaves: ranking for everybody, the stands close.
    third.send({ t: 'leave' });
    await expect.poll(async () => (await state(s.page)).view, { timeout: 30_000 }).toBe('result');
    await expect(id(s.page, 'ranking').locator('tr')).toHaveCount(3);
    await expect(id(s.page, 'again')).toBeHidden();
    await expect(id(s.page, 'stands')).toBeHidden();
    await expect(id(s.page, 'quit')).toHaveText('Arrêter de regarder');
    await shot(s.page, 'result');

    // The room closes under the spectator's feet.
    for (const p of [a.page, b.page]) {
      await expect.poll(async () => (await state(p)).view, { timeout: 30_000 }).toBe('result');
      await id(p, 'quit').click();
    }
    await expect.poll(async () => (await state(s.page)).view).toBe('menu');
    await expect(id(s.page, 'error')).toContainText('a fermé');
    await expect(id(s.page, 'fights')).toContainText('Aucun combat');
    for (const p of [a, b, s]) expect(p.errors, p.errors.join('\n')).toEqual([]);
  } finally {
    for (const c of clients) c.close();
    server.kill();
  }
});

test('the elephant comes in by the north gate, seen from the stands @online', async ({ browser }) => {
  test.setTimeout(180_000);
  // Fed by hand: the shared server of playwright.config.ts only lets one in.
  const { page, errors } = await open(browser, 'Spectatrix', 8091);
  await page.setViewportSize(FULL);
  const north = (JSON.parse(readFileSync('data/levels/arena.json', 'utf8')) as { gates: { id: string; entry: { z: number } }[] }).gates;
  const gate = north.findIndex((g) => g.id === 'north');
  // Through the gate, then just past it.
  for (const [name, z] of [['elephant-gate', -11], ['elephant-in', -8.6]] as const) {
    await page.evaluate(({ gate, z }) => {
      const feed = window.online!.feed;
      const players = [{ slot: 0, name: 'Alba', cls: 'sword' as const }, { slot: 1, name: 'Brutus', cls: 'spear' as const }];
      feed({ t: 'watching', id: '0badcafe', host: 'Alba', private: false, phase: 'fight', players });
      const peer = (slot: number, x: number) => [slot, x, -7, 3.14, 80, 'idle' as const, 0, 0, 0, 0, 0, 0, 0] as const;
      const beast = { kind: 'elephant' as const, gate, x: 0, z, heading: 0, hp: 400, hpMax: 400, action: 'enter' as const, t: 1, flash: 0, telegraph: null };
      feed({
        t: 'snap', k: 600, cd: 0, ack: 0, you: null, ps: [[...peer(0, -3)], [...peer(1, 3)]], ev: [], beast, crowd: 75,
        vote: { id: 1, open: false, left: 0, options: ['lion', 'tiger', 'elephant', 'nothing'], tally: [1, 0, 3, 0], last: { id: 1, choice: 'elephant' } },
      });
    }, { gate, z });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${DIR}/${name}.png` });
  }
  expect(errors, errors.join('\n')).toEqual([]);
});

test('2 gladiators and 3 spectators: the vote lets a beast in @online', async ({ browser }) => {
  test.setTimeout(480_000);
  const server = spawn(process.execPath, ['dist-server/main.js'], { env: { ...process.env, PORT: '8093', SEED: '7', VOTE_PERIOD: '30', VOTE_OPEN: '25' } });
  const clients: TestClient[] = [];
  try {
    await new Promise<void>((resolve, reject) => { server.stdout.once('data', () => resolve()); server.once('exit', () => reject(new Error('server stopped'))); });
    const a = await open(browser, 'Alba', 8093);
    const b = await open(browser, 'Brutus', 8093);
    const s = await open(browser, 'Spectatrix', 8093);
    await id(a.page, 'create').click();
    await expect.poll(async () => (await state(a.page)).room).not.toBeNull();
    const arena = (await state(a.page)).roomId!;
    await id(b.page, `join-${arena}`).click();
    await id(b.page, 'ready').click();
    await expect(id(a.page, 'start')).toBeEnabled();
    await id(a.page, 'start').click();

    await id(s.page, 'refresh').click();
    await id(s.page, `watch-${arena}`).click();
    await expect.poll(async () => (await state(s.page)).watching).toBe(arena);
    for (const name of ['Livia', 'Marcus']) {
      const c = await TestClient.open(8093, name);
      clients.push(c);
      c.send({ t: 'watch', id: arena });
      await c.wait('watching');
    }
    await expect.poll(async () => { const v = (await state(s.page)).vote; return v?.open ? v.left : 0; }, { timeout: 120_000, intervals: [500] }).toBeGreaterThan(10);
    await id(s.page, 'vote-tiger').click();
    for (const c of clients) {
      await c.wait('snap', (m) => m.vote?.open === true);
      c.send({ t: 'vote', ballot: c.last('snap')!.vote!.id, option: 'tiger' });
      await c.wait('voted');
    }
    await expect(id(s.page, 'vote-tiger')).toContainText('· 3');
    await expect.poll(async () => (await state(s.page)).beast?.kind, { timeout: 60_000 }).toBe('tiger');
    for (const p of [a, b]) await expect.poll(async () => (await state(p.page)).beast?.kind).toBe('tiger');
    for (const p of [a, b, s]) expect(p.errors, p.errors.join('\n')).toEqual([]);
  } finally {
    for (const c of clients) c.close();
    server.kill();
  }
});
