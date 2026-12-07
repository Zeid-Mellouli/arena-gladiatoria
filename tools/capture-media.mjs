// Captures the README pictures into media/ from the PRODUCTION build (npm run build:prod first).
// Page screenshots only, through the test hooks (window.game, window.online). Real servers are started on
// free ports; nothing is mocked: the beasts are drawn by the real renderer through the stage() hook.
// Usage: node tools/capture-media.mjs   (needs Playwright's Chromium: npx playwright install chromium)
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, statSync, readdirSync } from 'node:fs';
import { WebSocket } from 'ws';

const PROTOCOL = 2; // shared/net/version.ts

const OUT = 'media';
const PORT_A = 8140, PORT_B = 8141;
const FULL = { width: 1280, height: 720 }, SMALL = { width: 640, height: 360 };
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
mkdirSync(OUT, { recursive: true });

const servers = [];
function startServer(port, env = {}) {
  const child = spawn(process.execPath, ['dist-server/main.js', '--prod'], { env: { ...process.env, PORT: String(port), ...env } });
  servers.push(child);
  return new Promise((resolve, reject) => { child.stdout.once('data', () => resolve()); child.once('exit', () => reject(new Error('server stopped'))); });
}

const browser = await chromium.launch({ args: ARGS });
const errors = [];
const skipped = [];
async function page(name, viewport = FULL, scale = 1) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale });
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(name + ' pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(name + ' console: ' + m.text()); });
  return p;
}
const jpg = (p, name, clip) => p.screenshot({ path: OUT + '/' + name + '.jpg', type: 'jpeg', quality: 85, clip, scale: 'css' });
const jpgDevice = (p, name, clip) => p.screenshot({ path: OUT + '/' + name + '.jpg', type: 'jpeg', quality: 85, clip, scale: 'device' });
async function game(name, query = 'manual=1&test=1') {
  const p = await page(name);
  await p.goto('http://localhost:' + PORT_A + '/?' + query);
  await p.waitForFunction(() => window.game && window.game.ready === true, null, { timeout: 60000 });
  return p;
}
async function attempt(name, fn) {
  try { await fn(); console.log('ok   ' + name); } catch (e) { skipped.push(name); console.log('SKIP ' + name + ': ' + String(e.message).split('\n')[0]); }
}

await startServer(PORT_A);
await startServer(PORT_B, { VOTE_PERIOD: '45', VOTE_OPEN: '40' });

// 1. Title screen (the loop runs, as for a player).
await attempt('title', async () => {
  const p = await game('title', 'test=1');
  await p.waitForTimeout(5000);
  await jpg(p, 'title');
  await p.context().close();
});

// 2. Class selection.
await attempt('classes', async () => {
  const p = await game('classes');
  await p.evaluate(() => { window.game.select(); window.game.step(30); });
  await jpg(p, 'class-selection');
  await p.context().close();
});

// 3. A real wave 1 fight, played by the bot (no spawned enemy).
await attempt('combat', async () => {
  const p = await game('combat');
  await p.evaluate(() => {
    const g = window.game;
    g.start(); g.bot(true);
    const busy = () => {
      const s = g.state;
      return s.time > 25 && s.enemies.filter((e) => e.action !== 'dead').length >= 2 && s.enemies.some((e) => e.action === 'windup');
    };
    for (let n = 0; n < 6000 && !busy(); n++) g.step(1, false);
    g.step(12);
  });
  await jpg(p, 'combat');
  await p.context().close();
});

// 4. The crowd calm and excited, the imperial box (the player is kept alive only for the framing).
await attempt('crowd and box', async () => {
  const p = await page('decor', FULL, 2);
  await p.goto('http://localhost:' + PORT_A + '/?manual=1&test=1');
  await p.waitForFunction(() => window.game && window.game.ready === true, null, { timeout: 60000 });
  await p.evaluate(() => { const g = window.game; g.start(); g.god(true); g.step(90); });
  await jpg(p, 'crowd-calm');
  await jpgDevice(p, 'imperial-box', { x: 440, y: 40, width: 400, height: 240 });
  await p.evaluate(() => { const g = window.game; g.crowd(100); g.step(40); });
  await jpg(p, 'crowd-excited');
  await p.context().close();
});

// 5. The three beasts in the arena, drawn by the client's real renderer (stage hook).
await attempt('beasts', async () => {
  const p = await page('beasts');
  await p.goto('http://localhost:' + PORT_A + '/online.html?test=1');
  await p.waitForFunction(() => window.online !== undefined, null, { timeout: 60000 });
  const base = { gate: 0, hp: 100, hpMax: 160, flash: 0, t: 0.4, telegraph: null };
  await p.evaluate((b) => window.online.stage({
    beasts: [
      { ...b, kind: 'lion', x: -4.6, z: 0.4, heading: 0.7, action: 'windup', telegraph: { x: -3.7, z: 1.5, radius: 1.1, progress: 0.6 } },
      { ...b, kind: 'tiger', x: -1.2, z: 0.6, heading: -0.9, action: 'walk', hp: 65, hpMax: 130 },
      { ...b, kind: 'elephant', x: 4.4, z: -0.4, heading: -0.6, action: 'idle', hp: 320, hpMax: 400 },
    ],
    gladiator: { x: 1.2, z: 1.2, heading: 0.3, cls: 'sword' },
  }), base);
  await p.addStyleTag({ content: '#hud { display: none; }' });
  await p.waitForTimeout(2000);
  await jpg(p, 'beasts');
  await p.context().close();
});

// 6 and 7. Online lobby with two players, then the spectator's vote panel on a server with a longer ballot.
const st = (p) => p.evaluate(() => window.online.state);
async function player(name, port) {
  const p = await page(name, SMALL);
  await p.goto('http://localhost:' + port + '/online.html?test=1&quality=low');
  await p.waitForFunction(() => window.online !== undefined, null, { timeout: 60000 });
  await p.locator('[data-id="name"]').fill(name);
  await p.locator('[data-id="connect"]').click();
  await p.waitForFunction(() => window.online.state.view === 'menu', null, { timeout: 60000 });
  return p;
}
const full = async (p, name) => { await p.setViewportSize(FULL); await p.waitForTimeout(1200); await jpg(p, name); await p.setViewportSize(SMALL); };

await attempt('online lobby', async () => {
  const a = await player('Alba', PORT_A), b = await player('Brutus', PORT_A);
  await a.locator('[data-id="create"]').click();
  await a.waitForFunction(() => window.online.state.room !== null, null, { timeout: 30000 });
  const code = (await st(a)).room;
  await b.locator('[data-id="code"]').pressSequentially(code.toLowerCase());
  await b.locator('[data-id="join"]').click();
  await b.locator('[data-id="class-spear"]').click();
  await b.locator('[data-id="ready"]').click();
  await a.waitForFunction(() => !document.querySelector('[data-id="start"]').disabled, null, { timeout: 30000 });
  await full(a, 'online-lobby');
  await a.context().close(); await b.context().close();
});

await attempt('spectator vote', async () => {
  // The two gladiators are plain protocol clients (they speak the real protocol over a real socket), so that the
  // only page drawing is the spectator's: three software-drawn pages on one machine would show a false, huge ping.
  const open = async (name) => {
    const socket = new WebSocket('ws://127.0.0.1:' + PORT_B);
    const msgs = [];
    socket.on('message', (d) => msgs.push(JSON.parse(String(d))));
    socket.on('error', () => {});
    await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
    const send = (m) => socket.send(JSON.stringify(m));
    const wait = async (t, ok = () => true) => { for (let i = 0; i < 200; i++) { const m = msgs.find((x) => x.t === t && ok(x)); if (m) return m; await new Promise((r) => setTimeout(r, 50)); } throw new Error('no ' + t); };
    send({ t: 'hello', v: PROTOCOL, name, token: '' });
    await wait('welcome');
    return { socket, send, wait, msgs };
  };
  const alba = await open('Alba'), brutus = await open('Brutus');
  alba.send({ t: 'create' });
  const code = (await alba.wait('room')).code;
  brutus.send({ t: 'join', code });
  brutus.send({ t: 'class', cls: 'spear' });
  brutus.send({ t: 'ready', ready: true });
  await alba.wait('room', (m) => m.players.length === 2 && m.players.every((p) => p.ready || p.slot === m.host));
  alba.send({ t: 'start' });
  await alba.wait('start');
  const s = await player('Livia', PORT_B);
  await s.locator('[data-id="refresh"]').click().catch(() => {});
  await s.locator('[data-id="watch-' + code + '"]').waitFor({ timeout: 60000 });
  await s.locator('[data-id="watch-' + code + '"]').click();
  await s.waitForFunction((c) => window.online.state.watching === c, code, { timeout: 30000 });
  await s.waitForFunction(() => { const v = window.online.state.vote; return v && v.open && v.left > 25; }, null, { timeout: 120000, polling: 500 });
  console.log('ping at small size: ' + (await st(s)).ping);
  await s.setViewportSize(FULL);
  await s.waitForFunction(() => window.online.state.ping < 150, null, { timeout: 25000, polling: 250 }).catch(() => {});
  console.log('ping at full size: ' + (await st(s)).ping);
  await jpg(s, 'spectator-vote');
  await s.context().close();
  alba.socket.close(); brutus.socket.close();
});

await browser.close();
for (const c of servers) c.kill();
const files = readdirSync(OUT).map((f) => [f, statSync(OUT + '/' + f).size]);
console.log(JSON.stringify({ skipped, errors, files }, null, 1));
