// The spectators' bets, on the server: window, wallet, payouts, refusals, and no effect on the fight.
import { describe, expect, it } from 'vitest';
import { Lobby, type Link, type LobbyLimits, type Session } from '../../server/lobby';
import { readEnv } from '../../server/config';
import { CFG } from '../../shared/sim/data';
import { eliminate } from '../../shared/sim/arena';
import { parseClient, type ClientMsg, type ServerMsg } from '../../shared/net/protocol';

const B = CFG.online.bet;
const HOLD = B.countdown * 60;
const WINDOW = HOLD + (CFG.online.countdown + B.open) * 60;
const AFTER = Math.ceil(CFG.flow.defeatDelay * 60) + 2;
const GAP = B.minInterval * 60;

type Bets = Extract<ServerMsg, { t: 'bets' }>;
interface Guest { box: ServerMsg[]; link: Link; s: Session; token: string }

const errors = (g: Guest) => g.box.flatMap((m) => (m.t === 'error' ? [m.code] : []));
const bets = (g: Guest): Bets => g.box.filter((m): m is Bets => m.t === 'bets').at(-1)!;

/** A room of `n` gladiators with `stands` spectators, not started. */
function table(n = 2, stands = 1, rules: LobbyLimits['bet'] = {}) {
  const lobby = new Lobby(3, {}, { bet: rules });
  const join = (name = 'x', token = ''): Guest => {
    const box: ServerMsg[] = [];
    const link: Link = { send: (m) => box.push(JSON.parse(JSON.stringify(m)) as ServerMsg), close: () => {} };
    const s = lobby.hello(link, name, token);
    return { box, link, s, token: s.token };
  };
  const say = (g: Guest, ...msgs: ClientMsg[]) => msgs.forEach((m) => lobby.handle(g.s, m));
  const players = Array.from({ length: n }, (_, i) => join(`J${i}`));
  say(players[0], { t: 'create' });
  const room = players[0].s.room!;
  for (const p of players.slice(1)) say(p, { t: 'join', code: room.code }, { t: 'ready', ready: true });
  const watchers = Array.from({ length: stands }, (_, i) => join(`S${i}`));
  for (const w of watchers) say(w, { t: 'watch', id: room.id });
  const ticks = (k: number) => { for (let i = 0; i < k; i++) lobby.tick(); };
  const start = () => say(players[0], { t: 'start' });
  /** Past the bet rate limit, then one bet. */
  const bet = (g: Guest, slot: number, amount: number) => { ticks(GAP); say(g, { t: 'bet', slot, amount }); };
  /** Past the window, then every gladiator but `slot` falls (null: the clock runs out on a draw). */
  const win = (slot: number | null) => {
    ticks(room.betLeft);
    const m = room.match!;
    if (slot === null) {
      for (const g of m.list) { g.p.hp = 50; g.dealt = 0; }
      m.over = true;
    } else for (const g of m.list) if (g.slot !== slot) eliminate(m, g, null);
    ticks(AFTER);
    expect(room.phase).toBe('result');
  };
  const again = () => {
    say(players[0], { t: 'lobby' });
    for (const p of players.slice(1)) say(p, { t: 'ready', ready: true });
    start();
  };
  return { lobby, room, players, watchers, join, say, ticks, start, bet, win, again };
}

describe('betting window', () => {
  it('holds the fight for the countdown only when somebody watches', () => {
    const empty = table(2, 0);
    empty.start();
    expect(empty.room.hold).toBe(0);
    empty.ticks(1);
    expect(empty.room.match!.tick).toBe(1);

    const t = table();
    t.start();
    t.ticks(HOLD);
    expect(t.room.match!.tick).toBe(0);
    const snaps = t.players[1].box.filter((m): m is Extract<ServerMsg, { t: 'snap' }> => m.t === 'snap');
    expect(snaps[0].cd).toBeGreaterThan(B.countdown + CFG.online.countdown - 0.2);
    expect(snaps.at(-1)!.cd).toBeCloseTo(CFG.online.countdown, 1);
    t.ticks(1);
    expect(t.room.match!.tick).toBe(1);
  });

  it('takes bets from the start until the first seconds of fighting, and refuses them outside', () => {
    const t = table(2, 3);
    const [a, b, c] = t.watchers;
    t.bet(a, 0, 10);
    expect(errors(a)).toEqual(['betClosed']);
    expect(bets(a)).toMatchObject({ balance: B.start, open: false, odds: 0, bet: null, result: null });
    t.start();
    expect(bets(a)).toMatchObject({ open: true, left: WINDOW / 60, odds: 2, min: B.min, max: B.start });
    t.bet(a, 0, 10);
    expect(bets(a)).toMatchObject({ balance: B.start - 10, bet: { slot: 0, amount: 10 }, max: B.start - 10 });
    // The last tick of the window.
    t.ticks(t.room.betLeft - 1);
    t.say(b, { t: 'bet', slot: 1, amount: 5 });
    expect(errors(b)).toEqual([]);
    t.ticks(1);
    expect(bets(c)).toMatchObject({ open: false, left: 0 });
    t.bet(c, 0, 10);
    expect(errors(c)).toEqual(['betClosed']);
    expect(c.s.tokens).toBe(B.start);
    t.win(0);
    t.bet(c, 0, 10);
    expect(errors(c)).toEqual(['betClosed', 'betClosed']);
  });
});

describe('refusals', () => {
  it('refuses bad stakes and slots without debiting, so the balance never goes below zero', () => {
    const t = table(2, 1, { max: 60 });
    const w = t.watchers[0];
    t.start();
    for (const amount of [0, -5, 61, 1e12]) t.bet(w, 0, amount);
    t.bet(w, 4, 10);
    t.bet(w, -1, 10);
    expect(errors(w)).toEqual(['betAmount', 'betAmount', 'betAmount', 'betAmount', 'betSlot', 'betSlot']);
    expect(w.s.tokens).toBe(B.start);
    w.s.tokens = 20;
    t.bet(w, 0, 21);
    expect(errors(w).at(-1)).toBe('betAmount');
    t.bet(w, 0, 20);
    expect(w.s.tokens).toBe(0);
  });

  it('refuses a second bet, after leaving and coming back or reconnecting too, and spam', () => {
    const t = table();
    const w = t.watchers[0];
    t.start();
    t.bet(w, 0, 10);
    t.say(w, { t: 'bet', slot: 0, amount: 10 });
    expect(errors(w)).toEqual(['tooFast']);
    t.bet(w, 1, 10);
    expect(errors(w).at(-1)).toBe('betPlaced');
    t.say(w, { t: 'leave' }, { t: 'watch', id: t.room.id });
    t.bet(w, 1, 10);
    expect(errors(w).at(-1)).toBe('betPlaced');
    // Back to the menu, dropped, and back with the token.
    t.say(w, { t: 'leave' });
    t.lobby.drop(w.s, w.link);
    const back = t.join('S0', w.token);
    expect(back.s).toBe(w.s);
    t.say(back, { t: 'watch', id: t.room.id });
    expect(bets(back)).toMatchObject({ balance: B.start - 10, bet: { slot: 0, amount: 10 } });
    t.bet(back, 1, 10);
    expect(errors(back)).toEqual(['betPlaced']);
    expect(back.s.tokens).toBe(B.start - 10);
  });

  it('refuses the seated players, even fallen or gone to the stands', () => {
    const t = table(4);
    t.start();
    const [a, , c] = t.players;
    t.bet(a, 1, 10);
    eliminate(t.room.match!, t.room.match!.list[0], null);
    t.bet(a, 1, 10);
    t.say(c, { t: 'leave' }, { t: 'watch', id: t.room.id });
    t.bet(c, 1, 10);
    expect(errors(a)).toEqual(['betPlayer', 'betPlayer']);
    expect(errors(c)).toEqual(['betPlayer']);
    expect(t.room.bets.size).toBe(0);
    // A gladiator who has fallen is no longer in the running.
    t.bet(t.watchers[0], 0, 10);
    expect(errors(t.watchers[0])).toEqual(['betSlot']);
  });

  it('refuses a malformed message', () => {
    for (const bad of ['{"t":"bet"}', '{"t":"bet","slot":0}', '{"t":"bet","slot":"0","amount":5}', '{"t":"bet","slot":0,"amount":"5"}',
      '{"t":"bet","slot":0,"amount":2.5}', '{"t":"bet","slot":0.5,"amount":2}', '{"t":"bet","slot":0,"amount":null}', '{"t":"bet","slot":0,"amount":1e400}'])
      expect(parseClient(bad), bad).toBeNull();
    expect(parseClient('{"t":"bet","slot":1,"amount":7,"balance":999}')).toEqual({ t: 'bet', slot: 1, amount: 7 });
  });
});

describe('settlement', () => {
  it('pays stake x fighters at the start to the winner and keeps the rest, with the ranking of the stands', () => {
    const t = table(3, 2);
    const [a, b] = t.watchers;
    t.start();
    t.bet(a, 2, 30);
    t.bet(b, 1, 40);
    t.win(2);
    expect(bets(a)).toMatchObject({ balance: B.start + 60, bet: null, result: { outcome: 'won', slot: 2, amount: 30, payout: 90 } });
    expect(bets(b)).toMatchObject({ balance: B.start - 40, result: { outcome: 'lost', payout: 0 } });
    expect(bets(b).top).toEqual([{ name: 'S0', tokens: 160, you: false }, { name: 'S1', tokens: 60, you: true }]);
    t.again();
    expect(bets(a)).toMatchObject({ balance: 160, open: true, result: null, bet: null });
    t.bet(a, 0, 1);
    expect(errors(a)).toEqual([]);
  });

  it('sends only the richest spectators', () => {
    const t = table(2, 8);
    expect(bets(t.watchers[7]).top).toHaveLength(B.top);
  });

  it('gives the stake back on a draw', () => {
    const t = table();
    t.start();
    t.bet(t.watchers[0], 0, 25);
    t.win(null);
    expect(t.room.result.map((r) => r.place)).toEqual([1, 1]);
    expect(bets(t.watchers[0])).toMatchObject({ balance: B.start, result: { outcome: 'refund', payout: 25 } });
  });

  it('gives it back when the fight is given up while bets are open, countdown included', () => {
    for (const after of [1, HOLD + CFG.online.countdown * 60 + 30]) {
      const t = table();
      t.start();
      t.bet(t.watchers[0], 0, 25);
      t.ticks(after);
      t.say(t.players[1], { t: 'leave' });
      t.ticks(AFTER);
      expect(t.room.phase).toBe('result');
      expect(bets(t.watchers[0]).result).toMatchObject({ outcome: 'refund' });
      expect(t.watchers[0].s.tokens).toBe(B.start);
    }
  });

  it('gives it back when the room closes, before telling the stands', () => {
    const t = table();
    const w = t.watchers[0];
    t.start();
    t.bet(w, 0, 25);
    t.say(t.players[0], { t: 'leave' });
    t.say(t.players[1], { t: 'leave' });
    expect(t.lobby.rooms.size).toBe(0);
    expect(w.s.tokens).toBe(B.start);
    expect(w.s.pending).toBe(0);
    expect(w.box.at(-1)).toEqual({ t: 'left' });
    expect(bets(w).result).toMatchObject({ outcome: 'refund' });
  });

  it('refills an empty wallet once nothing is staked, and stops at the cap', () => {
    const t = table(2, 1, { start: 100, cap: 150, max: 1000 });
    const w = t.watchers[0];
    t.start();
    t.bet(w, 1, 100);
    expect(w.s.tokens).toBe(0);
    t.win(0);
    expect(bets(w)).toMatchObject({ balance: B.refill, result: { outcome: 'lost' } });
    t.again();
    t.bet(w, 0, 50);
    t.win(0);
    expect(w.s.tokens).toBe(100);
    t.again();
    t.bet(w, 0, 90);
    t.win(0);
    expect(bets(w)).toMatchObject({ balance: 150, result: { outcome: 'won', payout: 140 } });
  });

  it('forgets a lost session and its stake; the same token then starts anew', () => {
    const t = table();
    const w = t.watchers[0];
    t.start();
    t.bet(w, 0, 25);
    const before = t.lobby.sessionCount;
    t.lobby.drop(w.s, w.link);
    t.ticks(CFG.online.reconnectSeconds * 60);
    expect(t.lobby.sessionCount).toBe(before - 1);
    expect([t.room.bets.size, t.room.outcomes.size, t.room.watchers.size]).toEqual([0, 0, 0]);
    expect(t.join('S0', w.token).s.tokens).toBe(B.start);
  });
});

describe('the bets never touch the fight', () => {
  /** A whole scripted fight: every picture of the match sent to a player, then the ranking. */
  function fight(stands: number, betting: boolean) {
    const t = table(3, stands);
    t.start();
    if (betting) {
      t.watchers.forEach((w, i) => t.say(w, { t: 'bet', slot: i, amount: 10 * (i + 1) }));
      expect(t.room.bets.size).toBe(stands);
    }
    let seq = 0;
    for (let k = 0; k < 60 * 300 && t.room.phase === 'fight'; k++) {
      const m = t.room.match!;
      if (t.room.hold === 0) {
        seq++;
        for (const g of m.list) {
          let foe = null, d = Infinity;
          for (const o of m.list) {
            const away = Math.hypot(o.p.x - g.p.x, o.p.z - g.p.z);
            if (o !== g && o.alive && away < d) { foe = o; d = away; }
          }
          if (!g.alive || !foe) continue;
          const far = d > 1.5;
          t.say(t.players[g.slot], {
            t: 'in', s: seq, mx: far ? (foe.p.x - g.p.x) / d : 0, mz: far ? (foe.p.z - g.p.z) / d : 0,
            ax: foe.p.x, az: foe.p.z, a: !far && seq % 20 === g.slot, b: false, r: false, e: false,
          });
        }
      }
      t.ticks(1);
    }
    expect(t.room.phase).toBe('result');
    const pictures = t.players[0].box.filter((m) => m.t === 'snap' && m.k > 0);
    return { pictures, ranking: t.room.result, ticks: t.room.match!.tick, rng: t.room.match!.rng };
  }

  it('gives the same pictures and ranking for the same seed, with and without bets', () => {
    const alone = fight(0, false);
    const watched = fight(3, false);
    const bet = fight(3, true);
    expect(alone.pictures.length).toBeGreaterThan(100);
    expect(alone.ranking.some((r) => r.dealt > 0)).toBe(true);
    expect(bet).toEqual(alone);
    expect(watched).toEqual(alone);
  }, 60_000);

  it('takes no cheer during the betting countdown', () => {
    const t = table();
    t.start();
    t.ticks(60);
    t.say(t.watchers[0], { t: 'cheer' });
    expect(t.room.match!.gauge).toBe(0);
    t.ticks(HOLD);
    t.say(t.watchers[0], { t: 'cheer' });
    expect(t.room.match!.gauge).toBe(CFG.online.gauge.perCheer);
  });
});

describe('environment', () => {
  it('overrides the bet settings, and leaves them alone otherwise', () => {
    expect(readEnv({}, false).bet).toBeUndefined();
    expect(readEnv({ BET_COUNTDOWN: '0', BET_OPEN: '30' }, false).bet).toEqual({ countdown: 0, open: 30 });
  });
});
