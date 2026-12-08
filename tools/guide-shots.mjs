// Takes the pictures of the "How to play" guide from the game itself, into assets/guide/.
// Usage: npm run build, then: node tools/guide-shots.mjs, then npm run build again to ship them.
// One preview server, one browser, one page at a time.
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { chromium } from '@playwright/test';

const MAX_HP = JSON.parse(readFileSync('data/config.json', 'utf8')).online.maxHp;
const PORT = 4189;
const OUT = 'assets/guide';
const BASE = `http://localhost:${PORT}`;
/** The middle of a 1280x720 view: the gladiators are read better than on the whole picture. */
const CLOSE = { x: 320, y: 180, width: 640, height: 360 };
const WIDE = { x: 160, y: 90, width: 960, height: 540 };

const server = spawn(`npx vite preview --port ${PORT} --strictPort`, { shell: true, stdio: 'ignore' });
let browser;

async function shoot(name, { path, lang = 'fr', viewport = { width: 1280, height: 720 }, mobile = false, hide = '', setup, clip }) {
  const context = await browser.newContext({ viewport, locale: lang === 'fr' ? 'fr-FR' : 'en-US', isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.goto(BASE + path);
  await page.waitForFunction(() => window.game?.ready === true || window.online !== undefined, null, { timeout: 60_000 });
  if (hide) await page.addStyleTag({ content: `${hide}{display:none!important}` });
  await setup(page);
  const file = `${OUT}/${name}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 72, clip });
  console.log(`${file} ${Math.round(statSync(file).size / 1024)} Ko`);
  await context.close();
}

const SOLO = '/?manual=1&test=1&seed=3&guide=0';
const ONLINE = '/online.html?test=1&guide=0';

/** A fight seen from the stands, fed as the server would send it. */
async function fight(page, { vote, beast }) {
  await page.evaluate(({ vote, beast, full }) => {
    const send = window.online.feed;
    const players = ['Alba', 'Brutus', 'Cassia', 'Livia'].map((name, slot) => ({ slot, name, cls: ['sword', 'spear', 'warhammer', 'trident'][slot] }));
    // [slot, x, z, heading, hp, action, ...]
    const at = [[-3, 0.5, 1.57], [-0.8, 0.5, -1.57], [2.2, -1.5, 0.6], [3.8, 0.8, -2.4]];
    send({ t: 'watching', id: '0badcafe', host: 'Alba', private: false, phase: 'fight', players });
    send({
      t: 'snap', k: 6, cd: 0, ack: 0, you: null, ev: [], crowd: 75,
      ps: at.map(([x, z, h], slot) => [slot, x, z, h, Math.round(full * (1 - 0.15 * slot)), 'idle', 0, 0, 0, 0, 0, 0, 0]),
      beast: beast ? { kind: 'lion', gate: 0, x: 0.5, z: 3.2, heading: 3.14, hp: 200, hpMax: 200, action: 'idle', t: 0, flash: 0, telegraph: null } : null,
      vote: { id: 1, open: vote, left: 8, options: ['lion', 'tiger', 'elephant', 'nothing'], tally: [3, 1, 2, 0], last: null },
    });
  }, { vote, beast, full: MAX_HP });
  await page.waitForTimeout(2500);
}

try {
  mkdirSync(OUT, { recursive: true });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE)).ok) break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  browser = await chromium.launch({
    executablePath: process.env.PW_BROWSER || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  await shoot('boss', {
    path: SOLO, hide: '#hud', clip: { ...WIDE, y: 0 },
    setup: (page) => page.evaluate(() => { const g = window.game; g.start('sword'); g.god(true); g.setWave(5); g.step(420); }),
  });
  await shoot('fight', {
    path: SOLO, hide: '#hud', clip: CLOSE,
    setup: (page) => page.evaluate(() => {
      const g = window.game;
      g.start('sword'); g.god(true); g.setWave(2); g.bot(true); g.step(240, false);
      for (let i = 0; i < 1200 && !(g.state.player.action === 'attack' && g.state.enemies.some((e) => Math.hypot(e.x - g.state.player.x, e.z - g.state.player.z) < 2.2)); i++) g.step(1, false);
      g.step(4);
    }),
  });
  await shoot('warning', {
    path: SOLO, hide: '#hud', clip: WIDE,
    setup: (page) => page.evaluate(() => {
      const g = window.game;
      // The Champion's blows have the widest red zones.
      g.start('sword'); g.god(true); g.setWave(5);
      for (let i = 0; i < 2400 && g.state.telegraphs.length === 0; i++) g.step(1, false);
      g.step(30);
    }),
  });
  await shoot('duel', { path: ONLINE, hide: '#hud', clip: CLOSE, setup: (page) => fight(page, { vote: false, beast: true }) });
  for (const lang of ['fr', 'en']) {
    // Only the touch layer is kept: the gauges would be unreadable at the size of the guide.
    await shoot(`touch-${lang}`, {
      path: SOLO, lang, viewport: { width: 640, height: 360 }, mobile: true, hide: '#hud [data-id="play"]',
      setup: (page) => page.evaluate(() => { const g = window.game; g.start('sword'); g.god(true); g.setWave(2); g.step(400); }),
    });
    await shoot(`stands-${lang}`, {
      path: ONLINE, lang, viewport: { width: 800, height: 450 }, hide: '#hud [data-id="fighters"], #hud .watchbar, #hud .col.right',
      setup: (page) => fight(page, { vote: true, beast: false }),
    });
  }
} finally {
  await browser?.close();
  if (process.platform === 'win32') execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' });
  else server.kill();
}
