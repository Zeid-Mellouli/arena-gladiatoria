// The ballot, the crowd gauge and the beast: rules alone, then the server with scripted clients.
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type GameServer, type ServerOptions } from '../../server/server';
import { Lobby, type Link, type Session } from '../../server/lobby';
import { TestClient } from '../helpers/net-client';
import { BEAST_ID, cheer, newMatch, releaseBeast, stepMatch, type Match } from '../../shared/sim/arena';
import { beastStats, beastWindup, damageBeast } from '../../shared/sim/beast';
import { castVote, newBallot, openBallot, VOTE_OPTIONS, winner, type BeastKind } from '../../shared/sim/vote';
import { ARENA, CFG } from '../../shared/sim/data';
import { newIntent, type Intent } from '../../shared/sim/state';
import { parseClient, type ClientMsg, type ServerMsg } from '../../shared/net/protocol';

const DT = 1 / 60;
const KINDS: BeastKind[] = ['lion', 'tiger', 'elephant'];
const GAUGE = CFG.online.gauge;

function match(period = 1000): Match {
  const m = newMatch(5, [{ slot: 0, cls: 'sword' }, { slot: 1, cls: 'spear' }], { period, open: 1 });
  m.countdown = 0;
  Object.assign(m.list[0].p, { x: 0, z: 0 });
  Object.assign(m.list[1].p, { x: -9, z: 5 });
  return m;
}
const run = (m: Match, steps: number, intents: Intent[] = []): void => { for (let i = 0; i < steps; i++) stepMatch(m, intents, DT); };
const until = (m: Match, ok: () => boolean, intents: Intent[] = []): number => {
  let n = 0;
  while (!ok() && n < 3000) { stepMatch(m, intents, DT); n++; }
  expect(ok()).toBe(true);
  return n;
};
/** A beast already on the sand at (x, z). */
function loose(m: Match, kind: BeastKind, x: number, z: number): NonNullable<Match['beast']> {
  releaseBeast(m, kind);
  const b = m.beast!;
  Object.assign(b, { action: 'idle', x, z, heading: Math.atan2(-x, -z) });
  return b;
}

describe('vote', () => {
  it('counts one vote per voter and ballot', () => {
    const b = newBallot();
    expect(castVote(b, 0, 'a', 'lion')).toBe('noVote');
    openBallot(b, 0, 10);
    expect(castVote(b, b.id, 'a', 'lion')).toBeNull();
    expect(castVote(b, b.id, 'a', 'tiger')).toBe('voted');
    expect(castVote(b, b.id - 1, 'b', 'lion')).toBe('noVote');
    expect(b.tally.reduce((x, y) => x + y)).toBe(1);
  });

  it('gives no choice on a tie or without votes', () => {
    expect(winner(VOTE_OPTIONS, [0, 0, 0, 0])).toBeNull();
    expect(winner(VOTE_OPTIONS, [2, 2, 0, 1])).toBeNull();
    expect(winner(VOTE_OPTIONS, [1, 3, 0, 2])).toBe('tiger');
    expect(winner(VOTE_OPTIONS, [1, 1, 0, 2])).toBe('nothing');
  });

  it('offers the elephant only to a loud crowd', () => {
    const b = newBallot();
    openBallot(b, GAUGE.elephantAt - 0.1, 10);
    expect(b.options).toEqual(['lion', 'tiger', 'nothing']);
    expect(castVote(b, b.id, 'a', 'elephant')).toBe('noVote');
    openBallot(b, GAUGE.elephantAt, 10);
    expect(b.options).toEqual(VOTE_OPTIONS);
  });

  it('opens on its period, releases the winner, and none opens while a beast lives', () => {
    const m = match(2);
    run(m, 119);
    expect(m.ballot.open).toBe(false);
    run(m, 1);
    expect(m.ballot.open).toBe(true);
    castVote(m.ballot, m.ballot.id, 'a', 'tiger');
    run(m, 60);
    expect(m.ballot.open).toBe(false);
    expect(m.ballot.last?.choice).toBe('tiger');
    expect(m.beast?.kind).toBe('tiger');
    expect(releaseBeast(m, 'lion')).toBe(false);
    const id = m.ballot.id;
    for (const g of m.list) g.p.hp = 1e6;
    run(m, 600);
    expect(m.ballot.id).toBe(id);
    m.beast!.action = 'idle';
    damageBeast(m.beast!, 1e6);
    until(m, () => m.ballot.id === id + 1);
  });

  it('releases nothing on an empty ballot', () => {
    const m = match(1);
    run(m, 60 + 60);
    expect(m.ballot.last).toEqual({ id: m.ballot.id, choice: null });
    expect(m.beast).toBeNull();
  });

  it('fills the gauge with cheers, capped, and lets it fall', () => {
    const m = match();
    for (let i = 0; i < 100; i++) cheer(m);
    expect(m.gauge).toBe(GAUGE.max);
    run(m, 60);
    expect(m.gauge).toBeCloseTo(GAUGE.max - GAUGE.decayPerSec, 5);
  });

  it('refuses a malformed vote', () => {
    for (const bad of ['{"t":"vote","ballot":1,"option":"dragon"}', '{"t":"vote","ballot":1.5,"option":"lion"}', '{"t":"vote","option":"lion"}', '{"t":"watch","code":"ab"}']) expect(parseClient(bad), bad).toBeNull();
    expect(parseClient('{"t":"cheer","gauge":100}')).toEqual({ t: 'cheer' });
  });
});

describe('beast', () => {
  it('comes through one of the gates, the same for the same seed, untouchable on the way', () => {
    const a = match(), b = match();
    releaseBeast(a, 'lion');
    releaseBeast(b, 'lion');
    expect(a.beast).toEqual(b.beast);
    expect(a.beast!.gate).toBeLessThan(ARENA.gates.length);
    expect(damageBeast(a.beast!, 1e6)).toBe(false);
    expect(a.beast!.hp).toBe(a.beast!.hpMax);
    until(a, () => a.beast!.action !== 'enter');
  });

  it.each(KINDS)('%s shows its ring before it hurts, and credits nobody', (kind) => {
    expect(beastWindup(kind)).toBeGreaterThanOrEqual(CFG.telegraph.minWindup);
    const m = match();
    const [v, other] = m.list;
    loose(m, kind, 3.5, 0);
    until(m, () => m.beast!.action === 'windup');
    expect(v.p.hp).toBe(CFG.online.maxHp);
    const warned = until(m, () => v.p.hp < CFG.online.maxHp);
    expect(warned * DT).toBeGreaterThanOrEqual(beastWindup(kind) - DT);
    expect(v.p.hp).toBe(CFG.online.maxHp - beastStats(kind).damage);
    expect(m.events.find((e) => e.type === 'hurt')!.by).toBe(BEAST_ID);
    v.p.hp = 1;
    until(m, () => !v.alive);
    expect(m.events.find((e) => e.type === 'out')!.by).toBe(BEAST_ID);
    expect(other.kills + v.kills).toBe(0);
    expect(m.over).toBe(true);
  });

  it('goes for the nearest living gladiator, round a column, without overlapping it', () => {
    const m = match();
    const col = ARENA.columns[0];
    const v = m.list[0];
    Object.assign(v.p, { x: col.x - 1.6, z: col.z });
    Object.assign(m.list[1].p, { x: 11, z: 4 });
    const b = loose(m, 'lion', col.x + 3, col.z);
    until(m, () => b.action === 'windup');
    expect(Math.hypot(b.x - v.p.x, b.z - v.p.z)).toBeLessThanOrEqual(beastStats('lion').attackRange);
    expect(Math.hypot(b.x - col.x, b.z - col.z)).toBeGreaterThanOrEqual(col.radius + beastStats('lion').radius - 1e-6);
    Object.assign(v.p, { x: b.x, z: b.z });
    run(m, 1);
    expect(Math.hypot(b.x - v.p.x, b.z - v.p.z)).toBeGreaterThanOrEqual(beastStats('lion').radius + CFG.player.radius - 0.01);
  });

  it('takes strikes and specials, dies, and its body goes', () => {
    const m = match();
    const g = m.list[0];
    g.p.hp = 1e6;
    const b = loose(m, 'lion', 0, 1.5);
    const aim = (over: Partial<Intent>): Intent[] => [{ ...newIntent(), aimX: b.x, aimZ: b.z, ...over }];
    stepMatch(m, aim({ attack: true }), DT);
    run(m, 20, aim({}));
    expect(b.hp).toBe(b.hpMax - CFG.classes.sword.weapon.hits[0].damage);
    run(m, 40, aim({}));
    const before = b.hp;
    g.p.action = 'idle';
    stepMatch(m, aim({ special: true }), DT);
    run(m, 30, aim({}));
    expect(b.hp).toBe(before - CFG.classes.sword.special.damage);
    expect(g.dealt).toBe(0);
    damageBeast(b, b.hp);
    expect(b.action).toBe('dead');
    run(m, Math.ceil(CFG.beasts.corpseTime / DT) + 1);
    expect(m.beast).toBeNull();
  });
});

describe('server: limits', () => {
  /** A lobby driven directly: two gladiators and one spectator, a ballot every second. */
  function table() {
    const lobby = new Lobby(3, { period: 1, open: 5 });
    const join = (token = '') => {
      const box: ServerMsg[] = [];
      const link: Link = { send: (m) => box.push(JSON.parse(JSON.stringify(m)) as ServerMsg), close: () => {} };
      return { box, link, s: lobby.hello(link, 'x', token) };
    };
    const a = join(), b = join(), w = join();
    lobby.handle(a.s, { t: 'create' });
    const code = a.s.room!.code, arena = a.s.room!.id;
    lobby.handle(b.s, { t: 'join', code });
    lobby.handle(b.s, { t: 'ready', ready: true });
    lobby.handle(a.s, { t: 'start' });
    const ticks = (n: number) => { for (let i = 0; i < n; i++) lobby.tick(); };
    const say = (s: Session, ...msgs: ClientMsg[]) => msgs.forEach((m) => lobby.handle(s, m));
    return { lobby, a, b, w, arena, join, ticks, say };
  }
  const errors = (box: ServerMsg[]) => box.flatMap((m) => (m.t === 'error' ? [m.code] : []));
  const OPEN = (CFG.online.countdown + 1) * 60 + 2;

  it('limits the rate of votes and cheers, and keeps the living out', () => {
    const t = table();
    t.say(t.w.s, { t: 'watch', id: t.arena });
    t.ticks(OPEN);
    const match = t.a.s.room!.match!;
    const id = match.ballot.id;
    t.say(t.a.s, { t: 'vote', ballot: id, option: 'lion' }, { t: 'cheer' });
    expect(errors(t.a.box)).toEqual(['alive', 'alive']);
    expect(match.gauge).toBe(0);
    t.say(t.w.s, { t: 'vote', ballot: id, option: 'lion' }, { t: 'vote', ballot: id, option: 'tiger' });
    expect(errors(t.w.box)).toEqual(['tooFast']);
    t.ticks(CFG.online.vote.minInterval * 60);
    t.say(t.w.s, { t: 'vote', ballot: id, option: 'tiger' });
    expect(errors(t.w.box)).toEqual(['tooFast', 'voted']);
    expect(match.ballot.tally.reduce((x, y) => x + y)).toBe(1);
    for (let i = 0; i < 20; i++) t.say(t.w.s, { t: 'cheer' });
    expect(match.gauge).toBe(GAUGE.perCheer);
  });

  it('gives no second vote to a reconnection, a second hello or a leave and return', () => {
    const t = table();
    t.say(t.w.s, { t: 'watch', id: t.arena });
    t.ticks(OPEN);
    const match = t.a.s.room!.match!;
    const vote: ClientMsg = { t: 'vote', ballot: match.ballot.id, option: 'lion' };
    t.say(t.w.s, vote);
    const token = (t.w.box[0] as Extract<ServerMsg, { t: 'welcome' }>).token;
    t.lobby.drop(t.w.s, t.w.link);
    t.ticks(60);
    const back = t.join(token);
    expect(back.s).toBe(t.w.s);
    expect(back.box.some((m) => m.t === 'watching')).toBe(true);
    t.say(back.s, vote);
    t.say(back.s, { t: 'leave' });
    t.lobby.drop(back.s, back.link);
    const again = t.join(token);
    t.say(again.s, { t: 'watch', id: t.arena });
    t.ticks(40);
    t.say(again.s, vote);
    expect(errors(again.box)).toEqual(['voted']);
    expect(errors(back.box)).toContain('voted');
    expect(match.ballot.tally.reduce((x, y) => x + y)).toBe(1);
  });

  it('holds a limited number of spectators, and ignores their orders', () => {
    const t = table();
    for (let i = 0; i < CFG.online.maxSpectators; i++) t.say(t.join().s, { t: 'watch', id: t.arena });
    const late = t.join();
    t.say(late.s, { t: 'watch', id: t.arena });
    expect(errors(late.box)).toEqual(['full']);
    t.say(late.s, { t: 'fights' });
    expect(late.box.at(-1)).toEqual({ t: 'fights', fights: [{ id: t.arena, host: 'x', phase: 'fight', private: false, players: 2, alive: 2, spectators: CFG.online.maxSpectators }] });
    const room = t.a.s.room!;
    const [first] = room.watchers;
    t.ticks(OPEN);
    const before = JSON.stringify(room.match!.list);
    t.say(first, { t: 'in', s: 1, mx: 1, mz: 0, ax: 0, az: 0, a: true, b: false, r: false, e: false }, { t: 'start' }, { t: 'class', cls: 'spear' });
    expect(JSON.stringify(room.match!.list)).toBe(before);
  });
});

describe('server and scripted clients: 2 gladiators, 3 spectators', () => {
  let server: GameServer | null = null;
  const clients: TestClient[] = [];
  const client = async (name: string): Promise<TestClient> => {
    const c = await TestClient.open(server!.port, name);
    clients.push(c);
    return c;
  };
  const start = async (o: Partial<ServerOptions>) => { server = await startServer({ port: 0, manual: true, seed: 7, rate: 1e6, burst: 1e6, ...o }); };
  afterEach(async () => {
    for (const c of clients.splice(0)) c.close();
    await server?.close();
    server = null;
  });

  it('a vote brings a beast in, shown to all, at 10 Hz to the stands', async () => {
    await start({ votePeriod: 2, voteOpen: 1 });
    const a = await client('Ana'), b = await client('Bo');
    a.send({ t: 'create' });
    const { code, id } = await a.wait('room');
    b.send({ t: 'join', code });
    await b.wait('room');
    b.send({ t: 'ready', ready: true });
    await b.sync();
    a.send({ t: 'start' });
    await a.wait('start');

    const stands = [await client('S1'), await client('S2'), await client('S3')];
    stands[0].send({ t: 'fights' });
    expect((await stands[0].wait('fights')).fights).toEqual([{ id, host: 'Ana', phase: 'fight', private: false, players: 2, alive: 2, spectators: 0 }]);
    for (const s of stands) {
      s.send({ t: 'watch', id });
      expect((await s.wait('watching')).players.map((p) => p.name)).toEqual(['Ana', 'Bo']);
    }
    const everyone = [a, b, ...stands];
    const sync = () => Promise.all(everyone.map((c) => c.sync()));
    const tick = async (n: number) => { for (let i = 0; i < n; i++) server!.lobby.tick(); await sync(); };
    const count = (c: TestClient) => c.received.filter((m) => m.t === 'snap').length;

    await tick(CFG.online.countdown * 60);
    const from = [count(a), count(stands[0])];
    await tick(60);
    expect([count(a) - from[0], count(stands[0]) - from[1]]).toEqual([CFG.online.snapshotHz, CFG.online.spectatorHz]);

    await tick(66);
    const ballot = stands[0].last('snap')!.vote;
    expect(ballot.open).toBe(true);
    expect(ballot.options).toEqual(['lion', 'tiger', 'nothing']);
    stands[0].send({ t: 'vote', ballot: ballot.id, option: 'lion' });
    stands[1].send({ t: 'vote', ballot: ballot.id, option: 'lion' });
    stands[2].send({ t: 'vote', ballot: ballot.id, option: 'tiger' });
    stands[2].send({ t: 'cheer' });
    for (const s of stands) await s.wait('voted');
    await tick(6);
    expect(a.last('snap')!.vote.tally).toEqual([2, 1, 0]);
    expect(a.last('snap')!.crowd).toBeGreaterThan(0);

    // The server keeps the ballot open a little longer than shown.
    await tick(66 + Math.round(CFG.online.vote.grace * 60));
    const snap = stands[1].last('snap')!;
    expect(snap.vote.last).toEqual({ id: ballot.id, choice: 'lion' });
    expect(snap.beast).toMatchObject({ kind: 'lion', hp: beastStats('lion').hp });
    expect(snap.you).toBeNull();
    expect(a.last('snap')!.beast!.kind).toBe('lion');

    // The beast attacks: its ring reaches the clients before the blow.
    let ring = false;
    for (let i = 0; i < 400 && !ring; i++) {
      await tick(3);
      ring = a.last('snap')!.beast?.telegraph != null;
    }
    expect(ring).toBe(true);
  }, 60_000);
});
