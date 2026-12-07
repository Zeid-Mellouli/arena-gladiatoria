// The production server: one port for the client, /health and the WebSocket; limits and cleanup.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startServer, type GameServer, type ServerOptions } from '../../server/server';
import { readEnv } from '../../server/config';
import { maskIp } from '../../server/log';
import { TestClient } from '../helpers/net-client';

let root = '', dist = '';
let server: GameServer | null = null;
const clients: TestClient[] = [];
const sockets: WebSocket[] = [];
const lines: string[] = [];

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'arena-'));
  dist = join(root, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html>solo');
  writeFileSync(join(dist, 'online.html'), '<!doctype html>online');
  writeFileSync(join(dist, 'assets', 'main-abc.js'), 'export const a = 1;\n'.repeat(100));
  writeFileSync(join(dist, '.env'), 'SECRET=1');
  writeFileSync(join(root, 'outside.txt'), 'outside');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  for (const s of sockets.splice(0)) s.terminate();
  await server?.close();
  server = null;
  lines.length = 0;
});

async function start(o: Partial<ServerOptions> = {}): Promise<GameServer> {
  server = await startServer({ port: 0, manual: true, staticDir: dist, log: (l) => lines.push(l), ...o });
  return server;
}
async function client(name: string): Promise<TestClient> {
  const c = await TestClient.open(server!.port, name);
  clients.push(c);
  return c;
}
/** A raw request: the path goes out exactly as written. */
function get(path: string, headers: Record<string, string> = {}, method = 'GET') {
  return new Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }>((resolve, reject) => {
    request({ host: '127.0.0.1', port: server!.port, path, headers, method }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
    }).on('error', reject).end();
  });
}
const connections = async (): Promise<number> => (JSON.parse(String((await get('/health')).body)) as { connections: number }).connections;
/** 'open', 'http <status>' or 'close <code>' of a bare WebSocket. */
function dial(path = '/ws', headers: Record<string, string> = {}): Promise<string> {
  const socket = new WebSocket(`ws://127.0.0.1:${server!.port}${path}`, { headers });
  sockets.push(socket);
  return new Promise((resolve) => {
    // A refused connection opens, then closes at once.
    socket.once('open', () => setTimeout(() => resolve('open'), 100));
    socket.once('close', (code) => resolve(`close ${code}`));
    socket.once('unexpected-response', (_req, res) => resolve(`http ${res.statusCode}`));
    socket.on('error', () => {});
  });
}

describe('http', () => {
  it('answers /health with counts and no secret', async () => {
    await start();
    const c = await client('Secretus');
    c.send({ t: 'create' });
    const code = (await c.wait('room')).code;
    const res = await get('/health');
    expect(res.status).toBe(200);
    expect(JSON.parse(String(res.body))).toMatchObject({ status: 'ok', rooms: 1, connections: 1 });
    for (const secret of ['Secretus', code, c.last('welcome')!.token]) {
      expect(String(res.body)).not.toContain(secret);
      expect(lines.join('\n')).not.toContain(secret);
    }
    expect(lines.join('\n')).not.toContain('127.0.0.1');
  });

  it('serves the client with types, cache headers and gzip', async () => {
    await start();
    const page = await get('/');
    expect([page.status, String(page.body), page.headers['content-type'], page.headers['cache-control']])
      .toEqual([200, '<!doctype html>solo', 'text/html; charset=utf-8', 'no-cache']);
    expect(String((await get('/online.html?test=1')).body)).toBe('<!doctype html>online');
    const js = await get('/assets/main-abc.js', { 'accept-encoding': 'gzip, br' });
    expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(js.headers['cache-control']).toContain('immutable');
    expect(js.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(js.body).toString()).toContain('export const a');
    expect((await get('/assets/main-abc.js', { 'accept-encoding': 'gzip', 'if-none-match': String(js.headers.etag) })).status).toBe(304);
    const head = await get('/', {}, 'HEAD');
    expect([head.status, head.body.length]).toEqual([200, 0]);
    expect((await get('/', {}, 'POST')).status).toBe(405);
  });

  it('serves nothing outside the built files', async () => {
    await start();
    for (const path of ['/../outside.txt', '/..%2foutside.txt', '/%2e%2e/outside.txt', '/assets/../../outside.txt', '/assets/..\\..\\outside.txt', '/.env', '/assets', '/assets/', '//etc/passwd', '/%00', '/%']) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
    }
  });

  it('refuses to start without a built client', async () => {
    await expect(startServer({ port: 0, manual: true, staticDir: join(dist, 'assets') })).rejects.toThrow('build:prod');
  });
});

describe('connection limits', () => {
  it('takes the game on /ws, refuses other paths and unlisted origins', async () => {
    await start({ allowedOrigins: ['https://arena.example'] });
    expect(await dial('/ws', { origin: 'https://arena.example' })).toBe('open');
    expect(await dial('/ws', { origin: 'https://evil.example' })).toBe('http 403');
    expect(await dial('/ws')).toBe('http 403');
    expect(await dial('/other', { origin: 'https://arena.example' })).toBe('http 404');
  });

  it('caps the total, and one address, without trusting a forwarded header', async () => {
    await start({ maxPerIp: 2 });
    expect(await dial()).toBe('open');
    expect(await dial('/ws', { 'x-forwarded-for': '9.9.9.9' })).toBe('open');
    expect(await dial('/ws', { 'x-forwarded-for': '8.8.8.8' })).toBe('close 1013');
    sockets[0].close();
    await expect.poll(connections).toBe(1);
    expect(await dial()).toBe('open');
  });

  it('behind a trusted proxy, counts the address the proxy wrote', async () => {
    await start({ maxPerIp: 1, maxConnections: 2, trustProxy: 1 });
    expect(await dial('/ws', { 'x-forwarded-for': '203.0.113.5' })).toBe('open');
    // What the caller claims comes first and is ignored.
    expect(await dial('/ws', { 'x-forwarded-for': '1.2.3.4, 203.0.113.5' })).toBe('close 1013');
    expect(await dial('/ws', { 'x-forwarded-for': '198.51.100.7' })).toBe('open');
    expect(await dial('/ws', { 'x-forwarded-for': '192.0.2.1' })).toBe('close 1013');
    expect(lines.join('\n')).toContain('ip=203.0.x.x');
    expect(lines.join('\n')).not.toContain('203.0.113.5');
  });

  it('cuts a message over the configured size', async () => {
    await start({ maxMessageBytes: 256 });
    const c = await client('Gros');
    c.socket.send('x'.repeat(300));
    await expect.poll(() => c.closed).toBe(true);
  });

  it('tells the clients to come back when it stops', async () => {
    const s = await start();
    const c = await client('Ana');
    const code = new Promise<number>((resolve) => c.socket.once('close', resolve));
    await s.close();
    expect(await code).toBe(1012);
  });
});

describe('rooms', () => {
  it('caps the number of rooms', async () => {
    await start({ maxRooms: 1 });
    const a = await client('A'), b = await client('B');
    a.send({ t: 'create' });
    await a.wait('room');
    b.send({ t: 'create' });
    expect((await b.wait('error')).code).toBe('full');
  });

  it('closes an idle room, but not one with activity', async () => {
    const s = await start({ roomIdleSeconds: 30 });
    const a = await client('A');
    a.send({ t: 'create' });
    await a.wait('room');
    for (let i = 0; i < 29 * 60; i++) s.lobby.tick();
    a.send({ t: 'ready', ready: true });
    await a.sync();
    for (let i = 0; i < 29 * 60; i++) s.lobby.tick();
    expect(s.lobby.rooms.size).toBe(1);
    for (let i = 0; i < 2 * 60; i++) s.lobby.tick();
    expect(s.lobby.rooms.size).toBe(0);
    await a.wait('left');
    expect((await a.wait('error')).code).toBe('idle');
    a.send({ t: 'create' });
    await a.sync();
    expect(s.lobby.rooms.size).toBe(1);
  });

  it('removes a room abandoned by dropped connections', async () => {
    const s = await start();
    const a = await client('A');
    a.send({ t: 'create' });
    await a.wait('room');
    a.close();
    await expect.poll(connections).toBe(0);
    for (let i = 0; i < 16 * 60; i++) s.lobby.tick();
    expect(s.lobby.rooms.size).toBe(0);
  });
});

describe('environment', () => {
  it('reads and bounds the variables, keeping the defaults otherwise', () => {
    expect(readEnv({}, false)).toEqual({ port: 8080, host: '127.0.0.1', allowedOrigins: [] });
    const o = readEnv({ PORT: '3000', MAX_ROOMS: '4', MAX_CONNECTIONS: 'abc', MAX_MESSAGE_BYTES: '99999', TRUST_PROXY: '1', ALLOWED_ORIGINS: 'https://a.example/, https://b.example' }, true);
    expect(o).toMatchObject({ port: 3000, host: '0.0.0.0', maxRooms: 4, maxMessageBytes: 512, trustProxy: 1, allowedOrigins: ['https://a.example', 'https://b.example'] });
    expect(o.maxConnections).toBeUndefined();
    expect(o.staticDir).toMatch(/dist$/);
  });

  it('masks addresses', () => {
    expect([maskIp('::ffff:192.168.1.20'), maskIp('2001:db8:1:2::3'), maskIp('junk')]).toEqual(['192.168.x.x', '2001:db8::x', '?']);
  });
});
