import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type GameServer, type ServerOptions } from '../../server/server';
import { TestClient } from '../helpers/net-client';
import { CFG } from '../../shared/sim/data';
import { MAX_MESSAGE_BYTES, parseClient } from '../../shared/net/protocol';
import type { Rank } from '../../shared/net/protocol';

let server: GameServer | null = null;
const clients: TestClient[] = [];

async function start(o: Partial<ServerOptions> = {}): Promise<GameServer> {
  server = await startServer({ port: 0, manual: true, seed: 7, rate: 1e6, burst: 1e6, ...o });
  return server;
}
async function client(name: string, token = ''): Promise<TestClient> {
  const c = await TestClient.open(server!.port, name, token);
  clients.push(c);
  return c;
}
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await server?.close();
  server = null;
});

/** A room with `n` players, all ready but the host. */
async function room(n: number): Promise<{ players: TestClient[]; code: string }> {
  const players: TestClient[] = [];
  for (let i = 0; i < n; i++) players.push(await client(`J${i}`));
  players[0].send({ t: 'create' });
  const code = (await players[0].wait('room')).code;
  for (const p of players.slice(1)) {
    p.send({ t: 'join', code });
    await p.wait('room');
    p.send({ t: 'ready', ready: true });
    await p.sync();
  }
  return { players, code };
}

async function startFight(players: TestClient[]): Promise<void> {
  players[0].send({ t: 'start' });
  await Promise.all(players.map((p) => p.wait('start')));
}

async function playRound(): Promise<{ ranking: Rank[]; ticks: number; hp: number[]; bytes: number }> {
  const s = await start();
  const { players, code } = await room(3);
  await startFight(players);
  const r = s.lobby.rooms.get(code)!;
  let ticks = 0;
  while (r.phase === 'fight' && ticks < (CFG.online.countdown + CFG.online.matchSeconds + 5) * 60) {
    players.forEach((p, slot) => p.fight(slot, 3, ticks / 3));
    await Promise.all(players.map((p) => p.sync()));
    const from = players.map((p) => p.received.length);
    for (let i = 0; i < 3; i++) s.lobby.tick();
    ticks += 3;
    if (r.phase === 'fight') await Promise.all(players.map((p, i) => p.wait('snap', () => true, from[i])));
  }
  const result = await players[2].wait('result');
  const hp = r.match!.list.map((g) => g.p.hp);
  const bytes = players[0].snapBytes;
  for (const c of clients.splice(0)) c.close();
  await server!.close();
  server = null;
  return { ranking: result.ranking, ticks: r.match!.tick, hp, bytes };
}

describe('a full round: the server and 3 scripted clients', () => {
  it('ends with one survivor, and the same seed gives the same round', async () => {
    const a = await playRound();
    const b = await playRound();
    expect(a.ranking.map((x) => x.place)).toEqual([1, 2, 3]);
    expect(a.hp.filter((h) => h > 0)).toHaveLength(1);
    expect(a.ranking[0].dealt).toBeGreaterThan(0);
    expect(b).toEqual(a);
  }, 60_000);
});

describe('rooms', () => {
  it('gives a 5-letter code, lists the open arenas and refuses what it must', async () => {
    await start();
    const a = await client('Ana');
    a.send({ t: 'create' });
    const made = await a.wait('room');
    expect(made.code).toMatch(/^[A-Z]{5}$/);
    const b = await client('Bo');
    expect((await b.wait('rooms')).rooms).toEqual([{ id: made.id, host: 'Ana', players: 1, private: false }]);
    b.send({ t: 'join', code: made.code === 'ZZZZZ' ? 'YYYYY' : 'ZZZZZ' });
    expect((await b.wait('error')).code).toBe('noRoom');
    a.send({ t: 'start' });
    expect((await a.wait('error')).code).toBe('tooFew');
    b.send({ t: 'join', code: made.code.toLowerCase() });
    await b.wait('room');
    a.send({ t: 'start' });
    await a.wait('error', (e) => e.code === 'notReady');
    b.send({ t: 'start' });
    await b.wait('error', (e) => e.code === 'notHost');
    b.send({ t: 'class', cls: 'warhammer' });
    b.send({ t: 'ready', ready: true });
    await b.sync();
    expect(a.last('room')!.players[1]).toMatchObject({ cls: 'warhammer', ready: true });
  });

  it('holds 5 players at most, and a fighting arena is neither listed nor joinable', async () => {
    await start();
    const { players, code } = await room(CFG.online.maxPlayers);
    const sixth = await client('Six');
    sixth.send({ t: 'join', code });
    expect((await sixth.wait('error')).code).toBe('full');
    await startFight(players);
    sixth.send({ t: 'list' });
    await sixth.sync();
    expect(sixth.last('rooms')!.rooms).toEqual([]);
    sixth.send({ t: 'join', code });
    await sixth.wait('error', (e) => e.code === 'started');
  });
});

describe('protection', () => {
  it('rebuilds every message from known fields and clamps them', () => {
    const cheat = parseClient(JSON.stringify({ t: 'in', s: 1, mx: 9, mz: 9, ax: 1e9, az: 0, a: 1, x: 50, hp: 9999, damage: 100 }))!;
    expect(Object.keys(cheat).sort()).toEqual(['a', 'ax', 'az', 'b', 'e', 'mx', 'mz', 'r', 's', 't']);
    expect(cheat).toMatchObject({ ax: 100, a: false });
    if (cheat.t === 'in') expect(Math.hypot(cheat.mx, cheat.mz)).toBeCloseTo(1);
    for (const bad of ['', 'x', '[1]', 'null', '{"t":"win"}', '{"t":"in","s":"1"}', '{"t":"class","cls":"god"}', '{"t":"join","code":"abc"}',
      '{"t":"in","s":1,"mx":null,"mz":0,"ax":0,"az":0}', 'a'.repeat(MAX_MESSAGE_BYTES + 1)]) expect(parseClient(bad), bad).toBeNull();
  });

  it('ignores claims of position or health, and a flood of inputs gives no speed', async () => {
    const s = await start();
    const { players, code } = await room(2);
    await startFight(players);
    const m = s.lobby.rooms.get(code)!.match!;
    for (let i = 0; i < CFG.online.countdown * 60 + 1; i++) s.lobby.tick();
    const g = m.list[0], x = g.p.x, z = g.p.z;
    players[0].send({ t: 'in', s: 1, mx: 0, mz: 0, ax: 0, az: 0, x: 0, z: 0, hp: 1e6 });
    await players[0].sync();
    s.lobby.tick();
    expect([g.p.x, g.p.z, g.p.hp]).toEqual([x, z, g.p.hpMax]);
    for (let i = 2; i < 300; i++) players[0].send({ t: 'in', s: i, mx: x > 0 ? -1 : 1, mz: 0, ax: 0, az: 0 });
    await players[0].sync();
    s.lobby.tick();
    expect(Math.abs(g.p.x - x)).toBeLessThanOrEqual(CFG.classes.sword.moveSpeed / 60 + 1e-6);
  });

  it('cuts an oversized message, a flood and a silent connection', async () => {
    await start({ rate: 10, burst: 20, helloMs: 100 });
    const big = await client('Gros');
    big.socket.send('x'.repeat(MAX_MESSAGE_BYTES + 1));
    const flood = await client('Flot');
    for (let i = 0; i < 400; i++) flood.send({ t: 'list' });
    const { WebSocket } = await import('ws');
    const mute = new WebSocket(`ws://127.0.0.1:${server!.port}`);
    const muted = new Promise<void>((resolve) => mute.once('close', () => resolve()));
    await muted;
    await expect.poll(() => big.closed && flood.closed).toBe(true);
  });
});

describe('disconnection', () => {
  it('gives the seat back within 15 s, and eliminates after', async () => {
    const s = await start();
    const { players, code } = await room(3);
    await startFight(players);
    const r = s.lobby.rooms.get(code)!;
    const token = players[1].last('welcome')!.token;
    players[1].close();
    await players[0].wait('room', (m) => m.players[1]?.connected === false);
    for (let i = 0; i < 14 * 60; i++) s.lobby.tick();
    const back = await client('J1', token);
    expect(back.last('welcome')!.resumed).toBe(true);
    expect((await back.wait('room')).you).toBe(1);
    await back.wait('start');
    for (let i = 0; i < 2 * 60; i++) s.lobby.tick();
    expect(r.match!.list[1].alive).toBe(true);
    back.close();
    await players[0].wait('room', (m) => m.players[1]?.connected === false, players[0].received.length - 1);
    for (let i = 0; i < CFG.online.reconnectSeconds * 60; i++) s.lobby.tick();
    expect(r.match!.list[1].alive).toBe(false);
    expect(r.seats[1]).toBeNull();
  });

  it('passes the host on and removes an empty room', async () => {
    const s = await start();
    const { players } = await room(2);
    players[0].send({ t: 'leave' });
    expect((await players[1].wait('room', (m) => m.players.length === 1)).host).toBe(1);
    players[1].send({ t: 'leave' });
    await players[1].wait('left');
    expect(s.lobby.rooms.size).toBe(0);
  });
});

/** Everything this client was sent, as text: the secret must be nowhere in it. */
const heard = (c: TestClient): string => JSON.stringify(c.received);

describe('private rooms', () => {
  /** Ana's private room, Bo seated by its code. */
  async function hidden() {
    const s = await start();
    const a = await client('Ana'), b = await client('Bo');
    a.send({ t: 'create', private: true });
    const made = await a.wait('room');
    return { s, a, b, id: made.id, code: made.code };
  }
  async function seat(p: TestClient, code: string): Promise<void> {
    p.send({ t: 'join', code });
    await p.wait('room');
    p.send({ t: 'ready', ready: true });
    await p.sync();
  }

  it('is listed as private, refuses its public id and takes the right code', async () => {
    const { b, id, code } = await hidden();
    b.send({ t: 'list' });
    await b.sync();
    expect(b.last('rooms')!.rooms).toEqual([{ id, host: 'Ana', players: 1, private: true }]);
    b.send({ t: 'join', id });
    expect((await b.wait('error')).code).toBe('private');
    expect(b.last('room')).toBeUndefined();
    b.send({ t: 'join', code: code.toLowerCase() });
    expect(await b.wait('room')).toMatchObject({ id, code, private: true, you: 1 });
  });

  it('lets a public room be joined by its id', async () => {
    await start();
    const a = await client('Ana'), b = await client('Bo');
    a.send({ t: 'create' });
    const made = await a.wait('room');
    expect(made.private).toBe(false);
    expect(made.id).not.toBe(made.code);
    b.send({ t: 'join', id: made.id });
    expect((await b.wait('room')).code).toBe(made.code);
  });

  it('opens to spectators in the lobby, the fight and the result, and never tells them the code', async () => {
    const { s, a, b, id, code } = await hidden();
    const w = await client('Spec');
    w.send({ t: 'fights' });
    expect((await w.wait('fights')).fights).toEqual([{ id, host: 'Ana', phase: 'lobby', private: true, players: 1, alive: 0, spectators: 0 }]);
    w.send({ t: 'watch', id });
    expect(await w.wait('watching')).toMatchObject({ id, phase: 'lobby', private: true, players: [{ slot: 0, name: 'Ana' }] });
    // Votes and cheers wait for the fight.
    w.send({ t: 'vote', ballot: 1000, option: 'lion' });
    w.send({ t: 'cheer' });
    await seat(b, code);
    await w.wait('watching', (m) => m.players.length === 2);
    await startFight([a, b]);
    await w.wait('watching', (m) => m.phase === 'fight');
    expect(w.last('voted')).toBeUndefined();

    const late = await client('Late');
    late.send({ t: 'watch', id });
    expect((await late.wait('watching')).phase).toBe('fight');
    for (let i = 0; i < 12; i++) s.lobby.tick();
    await w.wait('snap');
    b.send({ t: 'leave' });
    await b.sync();
    for (let i = 0; i < (CFG.flow.defeatDelay + 1) * 60; i++) s.lobby.tick();
    await w.wait('result');
    a.send({ t: 'lobby' });
    await w.wait('watching', (m) => m.phase === 'lobby' && m.players.length === 1, w.received.length - 1);

    const token = w.last('welcome')!.token;
    w.close();
    const back = await client('Spec', token);
    await back.wait('watching');
    back.send({ t: 'leave' });
    back.send({ t: 'list' });
    back.send({ t: 'fights' });
    await back.sync();
    for (const c of [w, late, back]) {
      expect(c.received.length).toBeGreaterThan(2);
      expect(heard(c)).not.toContain(code);
    }
  });

  it('lets a spectator watch a public room in its lobby', async () => {
    await start();
    const { players, code } = await room(2);
    const w = await client('Spec');
    w.send({ t: 'watch', id: players[0].last('room')!.id });
    expect((await w.wait('watching')).phase).toBe('lobby');
    await startFight(players);
    await w.wait('watching', (m) => m.phase === 'fight');
    expect(heard(w)).not.toContain(code);
  });

  it('keeps the spectator limit in a private lobby', async () => {
    await start({ maxSpectators: 2 });
    const { id } = await (async () => {
      const a = await client('Ana');
      a.send({ t: 'create', private: true });
      return a.wait('room');
    })();
    for (const name of ['S1', 'S2']) {
      const w = await client(name);
      w.send({ t: 'watch', id });
      await w.wait('watching');
    }
    const third = await client('S3');
    third.send({ t: 'watch', id });
    expect((await third.wait('error')).code).toBe('full');
    expect(third.last('watching')).toBeUndefined();
  });

  it('closes an inactive room even while it is watched', async () => {
    const s = await start({ roomIdleSeconds: 30 });
    const a = await client('Ana'), w = await client('Spec');
    a.send({ t: 'create', private: true });
    const { id } = await a.wait('room');
    w.send({ t: 'watch', id });
    await w.wait('watching');
    for (let i = 0; i < 29 * 60; i++) s.lobby.tick();
    w.send({ t: 'cheer' });
    w.send({ t: 'watch', id });
    await w.sync();
    for (let i = 0; i < 2 * 60; i++) s.lobby.tick();
    expect(s.lobby.rooms.size).toBe(0);
    await w.wait('left');
  });

  it('blocks repeated wrong codes, on the same connection and on a new one', async () => {
    const { s, b, code } = await hidden();
    const wrong = code === 'ZZZZZ' ? 'YYYYY' : 'ZZZZZ';
    const { max, maxPerAddress, windowSeconds } = CFG.online.codeTries;
    const miss = async (c: TestClient, guess: string): Promise<string> => {
      const from = c.received.length;
      c.send({ t: 'join', code: guess });
      return (await c.wait('error', () => true, from)).code;
    };
    for (let i = 0; i < max; i++) expect(await miss(b, wrong)).toBe('noRoom');
    // Even the right code, now.
    expect(await miss(b, code)).toBe('tooManyTries');
    expect(b.last('room')).toBeUndefined();
    // New connections from the same address have their own tries, up to the address's.
    let total = max;
    while (total < maxPerAddress) {
      const c = await client('Again');
      for (let i = 0; i < max && total < maxPerAddress; i++, total++) expect(await miss(c, wrong)).toBe('noRoom');
    }
    const fresh = await client('Fresh');
    expect(await miss(fresh, code)).toBe('tooManyTries');
    for (let i = 0; i < windowSeconds * 60; i++) s.lobby.tick();
    b.send({ t: 'join', code });
    expect((await b.wait('room')).you).toBe(1);
  });

  it('refuses a malformed choice or identifier', () => {
    for (const bad of ['{"t":"create","private":"yes"}', '{"t":"join"}', '{"t":"join","id":"ABCDE"}', '{"t":"watch","code":"ABCDE"}', '{"t":"watch","id":12}'])
      expect(parseClient(bad), bad).toBeNull();
    expect(parseClient('{"t":"create"}')).toEqual({ t: 'create', private: false });
  });
});
