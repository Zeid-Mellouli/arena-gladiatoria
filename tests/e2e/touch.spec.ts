// Touch controls with real fingers (CDP touch events): move and strike, solo and online, several
// fingers, release on cancel and blur, nothing over the HUD. Pictures in docs/screenshots/touch/.
import { readFileSync } from 'node:fs';
import { expect as base, test, type Browser, type CDPSession, type Page } from '@playwright/test';

const MAX_HP = (JSON.parse(readFileSync('data/config.json', 'utf8')) as { online: { maxHp: number } }).online.maxHp;

const DIR = 'docs/screenshots/touch';
const SERVER = 'ws://localhost:8091';
const SIZES = [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 640, height: 360 }];
const expect = base.configure({ timeout: 30_000 });
type Size = (typeof SIZES)[number];
const tag = (s: Size): string => `${s.width}x${s.height}`;
const id = (page: Page, name: string) => page.locator(`[data-id="${name}"]`);

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

interface Phone { page: Page; cdp: CDPSession; errors: string[] }

async function phone(browser: Browser, size: Size): Promise<Phone> {
  const context = await browser.newContext({ viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'fr-FR' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return { page, cdp: await context.newCDPSession(page), errors };
}

interface Finger { id: number; x: number; y: number }
const touch = (p: Phone, type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', fingers: Finger[] = []) =>
  p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers });

async function centre(page: Page, name: string): Promise<{ x: number; y: number }> {
  const box = (await id(page, name).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A finger on the stick pushed toward a world direction (screen up is -Z). */
async function push(page: Page, dx: number, dz: number, finger = 1): Promise<Finger> {
  const c = await centre(page, 'touchStick');
  const len = Math.hypot(dx, dz) || 1;
  return { id: finger, x: c.x + (dx / len) * 50, y: c.y + (dz / len) * 50 };
}

/** What overlaps, leaves the screen or is too small for a finger. */
function clashes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const pick = [
      '[data-id="touchStick"]', '[data-id="touchAttack"]', '[data-id="touchBlock"]', '[data-id="touchDodge"]', '[data-id="touchSpecial"]', '[data-id="touchPause"]',
      '#hud .wave', '#hud .vitals', '#hud .tally', '#hud [data-id="boss"]',
      '[data-id="fighters"]', '.stage .col.right > .box:first-child', '.stage .own', '[data-id="stands"]',
    ];
    const found: string[] = [];
    const shown = pick.flatMap((s) => {
      const e = document.querySelector<HTMLElement>(s);
      if (!e || !e.checkVisibility()) return [];
      const r = e.getBoundingClientRect();
      return r.width && r.height ? [{ s, e, r }] : [];
    });
    for (const { s, r } of shown) {
      if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) found.push(`${s} leaves the screen`);
      if (s.includes('touch') && (r.width < 43.5 || r.height < 43.5)) found.push(`${s} too small ${r.width}x${r.height}`);
    }
    for (let i = 0; i < shown.length; i++) {
      for (let j = i + 1; j < shown.length; j++) {
        const a = shown[i], b = shown[j];
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        if (a.r.left < b.r.right - 0.5 && b.r.left < a.r.right - 0.5 && a.r.top < b.r.bottom - 0.5 && b.r.top < a.r.bottom - 0.5) found.push(`${a.s} over ${b.s}`);
      }
    }
    return found;
  });
}

interface Solo { screen: string; player: { x: number; z: number; action: string; specialCooldown: number }; enemies: { id: number; x: number; z: number; hp: number }[] }
const solo = (page: Page) => page.evaluate(() => window.game!.state as unknown as Solo);
const step = (page: Page, n: number) => page.evaluate((n) => window.game!.step(n), n);

async function openSolo(p: Phone): Promise<void> {
  await p.page.goto('/?manual=1&test=1');
  await expect.poll(() => p.page.evaluate(() => window.game?.ready === true)).toBe(true);
}

test('solo: fingers move, strike, guard, roll, use the special and pause @touch', async ({ browser }) => {
  test.setTimeout(240_000);
  const p = await phone(browser, SIZES[1]);
  const { page } = p;
  await openSolo(p);
  await step(page, 2);
  await expect(page.locator('#hud .controls').first()).toContainText('Visée automatique');
  await expect(page.locator('#hud .controls').first()).not.toContainText('Clic');
  await page.screenshot({ path: `${DIR}/solo-title-844x390.png` });
  await expect(id(page, 'touchStick')).toBeHidden();

  await page.evaluate(() => { window.game!.start('sword'); window.game!.god(true); });
  await step(page, 2);
  await expect(id(page, 'touchStick')).toBeVisible();
  await expect(id(page, 'special')).toBeHidden();

  // The stick moves; a second finger strikes while it is held.
  const from = (await solo(page)).player;
  const right = await push(page, 1, 0);
  await touch(p, 'touchStart', [right]);
  await step(page, 30);
  const moved = (await solo(page)).player;
  expect(moved.x - from.x).toBeGreaterThan(1);
  expect(Math.abs(moved.z - from.z)).toBeLessThan(0.2);
  const attack = { id: 2, ...(await centre(page, 'touchAttack')) };
  await touch(p, 'touchStart', [right, attack]);
  await step(page, 2);
  expect((await solo(page)).player.action).toBe('attack');
  // That finger leaves, the stick one stays.
  await touch(p, 'touchEnd');
  await step(page, 60);
  const rest = (await solo(page)).player;
  await step(page, 20);
  expect((await solo(page)).player.x).toBeCloseTo(rest.x, 3);

  // A foe behind: the automatic aim turns to it and the blows land.
  const foe = await page.evaluate(([x, z]) => window.game!.spawn('retiarius', x - 1.5, z), [rest.x, rest.z]);
  const hpOf = async () => (await solo(page)).enemies.find((e) => e.id === foe)?.hp ?? 0;
  const full = await hpOf();
  const button = { id: 3, ...(await centre(page, 'touchAttack')) };
  for (let i = 0; i < 60 && (await hpOf()) >= full; i++) {
    const s = await solo(page);
    const e = s.enemies.find((x) => x.id === foe)!;
    const far = Math.hypot(e.x - s.player.x, e.z - s.player.z) > 1.7;
    if (far) await touch(p, 'touchStart', [await push(page, e.x - s.player.x, e.z - s.player.z)]);
    else await touch(p, 'touchStart', [button]);
    await step(page, 15);
    await touch(p, 'touchEnd');
    await step(page, 10);
  }
  expect(await hpOf()).toBeLessThan(full);

  // Guard is held, and a cancelled touch lets go.
  await step(page, 90);
  const guard = { id: 4, ...(await centre(page, 'touchBlock')) };
  await touch(p, 'touchStart', [guard]);
  await step(page, 30);
  expect((await solo(page)).player.action).toBe('block');
  await touch(p, 'touchCancel');
  await step(page, 5);
  expect((await solo(page)).player.action).not.toBe('block');

  // Losing the focus releases the stick.
  await touch(p, 'touchStart', [await push(page, 0, 1)]);
  await step(page, 10);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const stopped = (await solo(page)).player;
  await step(page, 20);
  expect(Math.hypot((await solo(page)).player.x - stopped.x, (await solo(page)).player.z - stopped.z)).toBeLessThan(0.1);
  await touch(p, 'touchEnd');

  await step(page, 90);
  await id(page, 'touchDodge').tap();
  await step(page, 2);
  expect((await solo(page)).player.action).toBe('roll');
  await step(page, 60);
  await id(page, 'touchSpecial').tap();
  await step(page, 2);
  expect((await solo(page)).player.specialCooldown).toBeGreaterThan(5);

  await id(page, 'touchPause').tap();
  await step(page, 2);
  expect((await solo(page)).screen).toBe('pause');
  await expect(id(page, 'touchStick')).toBeHidden();
  await expect(id(page, 'touchPause')).toBeHidden();
  await page.screenshot({ path: `${DIR}/solo-pause-844x390.png` });
  await page.locator('[data-id="pause"] [data-act="resume"]').tap();
  await step(page, 2);
  expect((await solo(page)).screen).toBe('play');
  expect(p.errors, p.errors.join('\n')).toEqual([]);
});

for (const size of SIZES) {
  test(`solo controls cover no gauge at ${tag(size)} @touch`, async ({ browser }) => {
    test.setTimeout(240_000);
    const p = await phone(browser, size);
    const { page } = p;
    await openSolo(p);
    await page.evaluate(() => { window.game!.select(); window.game!.step(2); });
    await page.screenshot({ path: `${DIR}/solo-select-${tag(size)}.png` });
    // The boss wave shows every gauge at once.
    await page.evaluate(() => { window.game!.start('trident'); window.game!.god(true); window.game!.setWave(5); window.game!.step(420); });
    await expect(id(page, 'boss')).toBeVisible();
    await page.screenshot({ path: `${DIR}/solo-play-${tag(size)}.png` });
    expect(await clashes(page)).toEqual([]);
    // Notch and home bar (Chromium has none: the safe-area variables are set by hand).
    const inset = size.width > size.height ? { sat: 0, sar: 47, sab: 21, sal: 47 } : { sat: 47, sar: 0, sab: 34, sal: 0 };
    await page.addStyleTag({ content: `:root{--sat:${inset.sat}px;--sar:${inset.sar}px;--sab:${inset.sab}px;--sal:${inset.sal}px}` });
    const outside = await page.evaluate((i) => [...document.querySelectorAll<HTMLElement>('#hud [data-id^="touch"]')]
      .filter((e) => e.checkVisibility())
      .filter((e) => { const r = e.getBoundingClientRect(); return r.left < i.sal || r.right > innerWidth - i.sar || r.top < i.sat || r.bottom > innerHeight - i.sab; })
      .map((e) => e.dataset.id), inset);
    expect(outside).toEqual([]);
    await page.screenshot({ path: `${DIR}/solo-notch-${tag(size)}.png` });
    expect(p.errors, p.errors.join('\n')).toEqual([]);
  });
}

interface Online { view: string; you: number; countdown: number; room: string | null; peers: { slot: number; x: number; z: number; hp: number; alive: boolean; action: string }[] }
const online = (page: Page) => page.evaluate(() => window.online!.state as Online);

async function enter(page: Page, name: string, query = ''): Promise<void> {
  await page.goto(`/online.html?test=1${query}&server=${SERVER}`);
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
  await id(page, 'name').fill(name);
  await id(page, 'connect').click();
  await expect.poll(async () => (await online(page)).view).toBe('menu');
}

test('online: a finger walks to the rival and strikes @touch', async ({ browser }) => {
  test.setTimeout(300_000);
  const p = await phone(browser, SIZES[1]);
  const { page } = p;
  const other = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  await enter(page, 'Tactilis');
  await enter(other, 'Brutus', '&quality=low');
  await id(page, 'create').tap();
  await expect.poll(async () => (await online(page)).room).not.toBeNull();
  await id(other, 'code').fill((await online(page)).room!);
  await id(other, 'join').click();
  await id(other, 'ready').click();
  await id(page, 'start').tap();
  await expect.poll(async () => (await online(page)).view).toBe('fight');
  await expect.poll(async () => (await online(page)).countdown, { timeout: 60_000 }).toBe(0);
  await expect(id(page, 'touchStick')).toBeVisible();
  await expect(page.locator('.own-special')).toBeHidden();
  // A desktop has none of this.
  await expect(other.locator('[data-id^="touch"]')).toHaveCount(0);

  const gap = async () => {
    const s = await online(page);
    const me = s.peers.find((x) => x.slot === s.you)!;
    const foe = s.peers.find((x) => x.slot !== s.you)!;
    return { dx: foe.x - me.x, dz: foe.z - me.z, d: Math.hypot(foe.x - me.x, foe.z - me.z), hp: foe.hp, me };
  };
  const start = await gap();
  await touch(p, 'touchStart', [await push(page, start.dx, start.dz)]);
  await expect.poll(async () => {
    const g = await gap();
    await touch(p, 'touchMove', [await push(page, g.dx, g.dz)]);
    return g.d;
  }, { timeout: 90_000, intervals: [100] }).toBeLessThan(1.7);
  await touch(p, 'touchEnd');
  expect(Math.hypot((await gap()).me.x - start.me.x, (await gap()).me.z - start.me.z)).toBeGreaterThan(2);
  await expect.poll(async () => {
    await id(page, 'touchAttack').tap();
    return (await gap()).hp;
  }, { timeout: 60_000, intervals: [400] }).toBeLessThan(MAX_HP);
  await page.screenshot({ path: `${DIR}/online-live-844x390.png` });

  // The finger menu: open, close.
  await id(page, 'touchPause').tap();
  await expect(id(page, 'resume')).toBeVisible();
  await expect(id(page, 'touchStick')).toBeHidden();
  await id(page, 'resume').tap();
  await expect(id(page, 'touchStick')).toBeVisible();
  expect(p.errors, p.errors.join('\n')).toEqual([]);
});

for (const size of SIZES) {
  test(`online controls cover no panel at ${tag(size)} @touch`, async ({ browser }) => {
    test.setTimeout(240_000);
    const p = await phone(browser, size);
    const { page } = p;
    await enter(page, 'Tactilis');
    // Fed by hand: five fighters with long names, a full kill feed.
    const names = ['Maximilianus16c', 'Brutus', 'Cassia', 'Drusilla', 'Livia'];
    const fight = (hp: number) => page.evaluate(({ names, hp, full }) => {
      const send = window.online!.feed;
      const players = names.map((name, slot) => ({ slot, name, cls: 'warhammer' as const }));
      send({ t: 'room', id: '0badcafe', code: 'ABCDE', private: false, phase: 'lobby', you: 0, host: 0, players: players.map((x) => ({ ...x, ready: true, connected: true })) });
      send({ t: 'start', players } as Parameters<typeof send>[0]);
      send({
        t: 'snap', k: 6, cd: 0, ack: 0, you: null, ps: players.map((x) => [x.slot, -8 + 4 * x.slot, 0, 0, x.slot === 0 ? hp : full, x.slot === 0 && hp === 0 ? 'dead' as const : 'idle' as const, 0, 0, 0, 0, 0, 0, 0]),
        ev: [1, 2, 3, 4].map((v) => ['out' as const, v, 0, 0, 0, 0]), beast: null, crowd: 75,
        vote: { id: 1, open: true, left: 9, options: ['lion', 'tiger', 'elephant', 'nothing'], tally: [1, 0, 3, 0], last: null },
      });
    }, { names, hp, full: MAX_HP });
    await fight(MAX_HP);
    await expect(id(page, 'touchStick')).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${DIR}/online-fight-${tag(size)}.png` });
    expect(await clashes(page), 'alive').toEqual([]);
    // Eliminated: no stick nor buttons, but the menu stays within reach of a finger.
    await fight(0);
    await expect(id(page, 'touchStick')).toBeHidden();
    await expect(id(page, 'touchPause')).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${DIR}/online-out-${tag(size)}.png` });
    expect(await clashes(page), 'eliminated').toEqual([]);
    await id(page, 'touchPause').tap();
    await expect(id(page, 'abandon')).toBeVisible();
    expect(p.errors, p.errors.join('\n')).toEqual([]);
  });
}

test('a desktop gets no touch control and keeps its help @touch', async ({ page }) => {
  await page.goto('/?manual=1&test=1');
  await expect.poll(() => page.evaluate(() => window.game?.ready === true)).toBe(true);
  await page.evaluate(() => { window.game!.start('sword'); window.game!.step(5); });
  await expect(page.locator('[data-id^="touch"]')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/touchui/);
  await expect(id(page, 'special')).toBeVisible();
  await expect(page.locator('#hud .controls').first()).toContainText('Clic droit');
});
