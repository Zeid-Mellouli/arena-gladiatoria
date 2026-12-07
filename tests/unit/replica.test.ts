// The client's prediction against the real server rules, with the server's answers delayed.
import { describe, expect, it } from 'vitest';
import { Replica, type Snapshot } from '../../src/net/replica';
import { Lobby, type Link, type Session } from '../../server/lobby';
import { newIntent } from '../../shared/sim/state';
import type { Fighter, InputMsg, ServerMsg } from '../../shared/net/protocol';

describe('prediction and reconciliation', () => {
  it('stays on the server with 100 ms each way, and moves at once', () => {
    const lobby = new Lobby(11);
    const inbox: ServerMsg[] = [];
    const join = (box: ServerMsg[]): Session => {
      const link: Link = { send: (m) => box.push(JSON.parse(JSON.stringify(m)) as ServerMsg), close: () => {} };
      return lobby.hello(link, 'x', '');
    };
    const a = join(inbox), b = join([]);
    lobby.handle(a, { t: 'create' });
    lobby.handle(b, { t: 'join', code: a.room!.code });
    lobby.handle(b, { t: 'ready', ready: true });
    lobby.handle(a, { t: 'start' });
    const fighters = (inbox.find((m) => m.t === 'start') as { players: Fighter[] }).players;
    const replica = new Replica(fighters, 0);

    const LAG = 6; // ticks
    const up: { at: number; msg: InputMsg }[] = [];
    const down: { at: number; msg: Snapshot }[] = [];
    const intent = newIntent();
    let read = 0, moved = 0;
    for (let tick = 0; tick < 600; tick++) {
      while (down.length && down[0].at <= tick) replica.snapshot(down.shift()!.msg, tick / 60);
      // Walk back and forth, roll now and then, never into the other.
      intent.moveX = Math.floor(tick / 90) % 2 ? 1 : -1;
      intent.dodge = tick % 150 === 100;
      const x = replica.me!.p.x;
      const msg = replica.input(intent);
      if (msg) {
        up.push({ at: tick + LAG, msg });
        if (Math.abs(replica.me!.p.x - x) > 0.01) moved++;
      }
      while (up.length && up[0].at <= tick) lobby.handle(a, up.shift()!.msg);
      lobby.tick();
      for (; read < inbox.length; read++) {
        const m = inbox[read];
        if (m.t === 'snap') down.push({ at: tick + LAG, msg: m });
      }
    }
    expect(moved).toBeGreaterThan(300);
    const server = a.room!.match!.list[0].p;
    // The client is ahead by the orders still on their way, no more than that.
    expect(Math.hypot(replica.me!.p.x - server.x, replica.me!.p.z - server.z)).toBeLessThan(2);
    expect(replica.correction).toBeLessThan(0.2);
  });
});
