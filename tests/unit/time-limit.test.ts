import { describe, expect, it } from 'vitest';
import { newMatch, places, ranking, stepMatch, type Match } from '../../shared/sim/arena';
import { CFG } from '../../shared/sim/data';
import { Lobby, type Link } from '../../server/lobby';
import type { ServerMsg } from '../../shared/net/protocol';

const DT = 1 / 60;
const LIMIT = Math.round((CFG.online.countdown + CFG.online.matchSeconds) / DT);
const start = (): Match => newMatch(3, [{ slot: 0, cls: 'sword' }, { slot: 1, cls: 'spear' }, { slot: 2, cls: 'trident' }]);
const idleUntil = (m: Match, tick: number): void => { while (m.tick < tick) stepMatch(m, [], DT); };

describe('online time limit', () => {
  it('is five minutes of fight, set in data/config.json', () => {
    expect(CFG.online.matchSeconds).toBe(300);
  });

  it('holds four ballots, one a minute, and none left open at the end', () => {
    const m = start();
    const opened: { id: number; second: number }[] = [];
    let open = false;
    while (!m.over) {
      stepMatch(m, [], DT);
      if (m.ballot.open && !open) opened.push({ id: m.ballot.id, second: Math.round(m.fought / 60) });
      open = m.ballot.open;
    }
    expect(opened).toEqual([{ id: 1, second: 60 }, { id: 2, second: 120 }, { id: 3, second: 180 }, { id: 4, second: 240 }]);
    // No fifth ballot slips in on the last step.
    expect(m.ballot.id).toBe(4);
    expect(m.ballot.open).toBe(false);
  });

  it('ends a fight where nobody attacks, as a shared first place', () => {
    const m = start();
    idleUntil(m, LIMIT - 1);
    expect(m.over).toBe(false);
    idleUntil(m, LIMIT);
    expect(m.over).toBe(true);
    expect(places(ranking(m))).toEqual([1, 1, 1]);
  });

  it('ranks survivors by health, then damage dealt, above the fallen', () => {
    const m = start();
    const [a, b, c] = m.list;
    a.p.hp = 20; a.dealt = 90;
    b.p.hp = 60;
    c.alive = false; c.outTick = 500; c.p.hp = 0; c.dealt = 200;
    idleUntil(m, LIMIT);
    expect(ranking(m).map((g) => g.slot)).toEqual([1, 0, 2]);
    expect(places(ranking(m))).toEqual([1, 2, 3]);
  });

  it('outlasts the idle-room limit, takes a late reconnection and gives a bet back on a draw', () => {
    // An idle limit far shorter than the fight: it must only count outside fights.
    const lobby = new Lobby(3, {}, { roomIdleSeconds: 30 });
    const guest = (name: string, token = '') => {
      const box: ServerMsg[] = [];
      const link: Link = { send: (m) => box.push(m), close: () => {} };
      return { box, link, s: lobby.hello(link, name, token) };
    };
    const run = (seconds: number): void => { for (let i = 0; i < Math.round(seconds * 60); i++) lobby.tick(); };
    const players = ['A', 'B', 'C', 'D', 'E'].map((n) => guest(n));
    lobby.handle(players[0].s, { t: 'create' });
    const room = players[0].s.room!;
    for (const p of players.slice(1)) {
      lobby.handle(p.s, { t: 'join', code: room.code });
      lobby.handle(p.s, { t: 'ready', ready: true });
    }
    const fan = guest('Fan');
    lobby.handle(fan.s, { t: 'watch', id: room.id });
    lobby.handle(players[0].s, { t: 'start' });
    lobby.handle(fan.s, { t: 'bet', slot: 0, amount: 10 });
    expect(fan.s.tokens).toBe(CFG.online.bet.start - 10);

    run(CFG.online.bet.countdown + CFG.online.countdown + 250);
    lobby.drop(players[3].s, players[3].link);
    run(CFG.online.reconnectSeconds - 5);
    const back = guest('D', players[3].s.token);
    expect(back.s).toBe(players[3].s);
    expect(room.match!.list.find((g) => g.slot === back.s.slot)!.alive).toBe(true);
    expect(room.phase).toBe('fight');

    run(CFG.online.matchSeconds - 250 - (CFG.online.reconnectSeconds - 5) + CFG.flow.defeatDelay + 1);
    expect(room.phase).toBe('result');
    expect(room.result.map((r) => r.place)).toEqual([1, 1, 1, 1, 1]);
    expect(fan.s.tokens).toBe(CFG.online.bet.start);
    expect(lobby.rooms.size).toBe(1);
    run(31);
    expect(lobby.rooms.size).toBe(0);
  });
});
