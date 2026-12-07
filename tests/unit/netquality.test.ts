// Measures of the online game on a virtual network (tests/helpers/sim-net.ts).
// NETQ=1 prints them. Round trips of 100 and 200 ms, 20 ms jitter each way, 3 % retransmissions.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { duel, FRAME, run, SimClient, SimNet, type NetProfile } from '../helpers/sim-net';
import { CFG } from '../../shared/sim/data';
import { CLASSES } from '../../shared/sim/weapons';

const profiles: NetProfile[] = [
  { rtt: 100, jitter: 20, loss: 0.03 },
  { rtt: 200, jitter: 20, loss: 0.03 },
];
const say = (...a: unknown[]): void => { if (process.env.NETQ) process.stdout.write(`${a.join(' ')}
`); };
const pct = (list: number[], q: number): number => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * q)] ?? 0;
const mean = (list: number[]): number => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);

afterEach(() => { vi.unstubAllGlobals(); });

/** The shown remote gladiator, frame by frame: still while it should move, or jumping. */
function motion(client: SimClient, slot: number): { read(): void; freeze(): number; jump(): number } {
  const step = (CLASSES[client.replica!.peers[slot].cls].moveSpeed / 60);
  let x = NaN, z = NaN, frames = 0, still = 0, jumps = 0;
  return {
    read() {
      const p = client.replica!.peers[slot].p;
      if (!Number.isNaN(x)) {
        const d = Math.hypot(p.x - x, p.z - z);
        frames++;
        if (d < step * 0.25) still++;
        if (d > step * 2) jumps++;
      }
      x = p.x; z = p.z;
    },
    freeze: () => (100 * still) / frames,
    jump: () => (100 * jumps) / frames,
  };
}

function measure(profile: NetProfile, seed: number) {
  const net = new SimNet(seed);
  net.profile = profile;
  const [a, b] = duel(net);
  const w = new SimClient(net, 'Watcher');
  run(net, [a, b, w], 1000);
  w.send({ t: 'watch', code: a.room!.code });
  run(net, [a, b, w], 2000);
  const room = net.lobby.rooms.get(a.room!.code)!;
  // Far apart, clear of the walls.
  room.match!.list.forEach((g, i) => { g.p.x = g.p.px = i ? 5 : -5; g.p.z = g.p.pz = 0; });
  let tick = 0;
  const circle = (c: SimClient, phase: number) => { c.intent.moveX = Math.cos(tick / 30 + phase); c.intent.moveZ = Math.sin(tick / 30 + phase); };
  const drive = () => { tick++; circle(a, 0); circle(b, Math.PI); };
  run(net, [a, b, w], 3000, drive);
  a.corrections.length = 0;
  const seat = room.seats[0]!;
  const seen = motion(a, 1), stands = motion(w, 1);
  const delays: number[] = [], depth: number[] = [];
  let ack = seat.ack, skipped = 0, starved = 0, frames = 0;
  run(net, [a, b, w], 90_000, () => {
    // Read the previous step's server work before this one's.
    const d = seat.ack - ack;
    if (d > 0) delays.push(net.now - FRAME - a.sentAt.get(seat.ack)!);
    if (d > 1) skipped += d - 1;
    if (d === 0) starved++;
    ack = seat.ack;
    depth.push(seat.queue.length);
    frames++;
    seen.read(); stands.read();
    drive();
  });
  return {
    correctionP95: pct(a.corrections, 0.95), correctionMax: Math.max(...a.corrections),
    corrected: (100 * a.corrections.filter((c) => c > 0.05).length) / a.corrections.length,
    skipped: (100 * skipped) / frames, starved: (100 * starved) / frames,
    queue: mean(depth), orderMean: mean(delays), orderP95: pct(delays, 0.95),
    delay: a.replica!.delay, watchDelay: w.replica!.delay,
    freeze: seen.freeze(), jump: seen.jump(), watchFreeze: stands.freeze(), watchJump: stands.jump(),
  };
}

describe('moving under latency, jitter and retransmissions', () => {
  for (const profile of profiles) {
    it(`round trip ${profile.rtt} ms`, () => {
      const m = measure(profile, 5);
      say(`RTT ${profile.rtt}`, JSON.stringify(m, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
      // Bounds a little above what is measured; before the tuning: p95 0.19/0.5 m, queue 5 to 6,
      // order 188/245 ms, remote still 5/11 %, spectator 5/9 %.
      expect(m.correctionP95).toBeLessThan(0.12);
      expect(m.correctionMax).toBeLessThan(0.3);
      expect(m.queue).toBeLessThan(3.5);
      expect(m.orderMean).toBeLessThan(profile.rtt / 2 + 110);
      expect(m.freeze).toBeLessThan(3);
      expect(m.watchFreeze).toBeLessThan(4);
      expect(m.delay).toBeLessThanOrEqual(CFG.online.interpolationMax);
    }, 30_000);
  }
});

describe('vote under latency', () => {
  for (const profile of profiles) {
    it(`a vote clicked while the panel still shows time is counted, round trip ${profile.rtt} ms`, () => {
      const net = new SimNet(5);
      net.lobby = new (net.lobby.constructor as typeof import('../../server/lobby').Lobby)(5, { period: 3, open: 2 });
      net.profile = { ...profile, loss: 0 };
      const [a, b] = duel(net);
      const w = new SimClient(net, 'Watcher');
      run(net, [a, b, w], 1000);
      w.send({ t: 'watch', code: a.room!.code });
      // For each remaining time shown, click once and see whether the server took it.
      const results: string[] = [];
      let last = 0, clicked = 0;
      for (const shown of [1, 0.5, 0.3, 0.15]) {
        const before = w.log.length;
        run(net, [a, b, w], 12_000, () => {
          const v = w.replica?.vote;
          if (v?.open && v.id !== clicked && v.id !== last && v.left <= shown && v.left > 0) {
            clicked = v.id;
            w.send({ t: 'vote', ballot: v.id, option: 'nothing' });
          }
        });
        const taken = w.log.slice(before).some((m) => m.t === 'voted');
        results.push(`${shown}s:${taken ? 'ok' : 'refused'}`);
        last = clicked;
      }
      say(`vote RTT ${profile.rtt}`, results.join(' '));
      expect(results.filter((r) => r.endsWith('refused'))).toEqual([]);
    }, 30_000);
  }
});

describe('parry window under latency', () => {
  for (const profile of profiles) {
    it(`round trip ${profile.rtt} ms`, () => {
      const net = new SimNet(5);
      net.profile = profile;
      const [a, b] = duel(net);
      let tick = 0;
      const applied: number[] = [];
      const room = net.lobby.rooms.get(a.room!.code)!;
      const p = room.match!.list[1].p;
      let pressed = 0, was = false;
      // The defender presses block every 1.5 s: how long until the server raises the guard.
      run(net, [a, b], 120_000, () => {
        const blocking = p.action === 'block';
        if (blocking && !was && pressed) { applied.push(net.now - FRAME - pressed); pressed = 0; }
        was = blocking;
        tick++;
        const hold = tick % 90 < 30;
        if (hold && !b.intent.block) pressed = net.now;
        b.intent.block = hold;
      });
      // A defender who has learnt the usual delay and aims the blow at the middle of the window:
      // the share of attempts where the real delay still leaves the blow inside it.
      const usual = pct(applied, 0.5);
      const share = (window: number): number => (100 * applied.filter((d) => Math.abs(d - usual) <= window * 500).length) / applied.length;
      const window = CLASSES.sword.block.perfectWindow;
      say(`parry RTT ${profile.rtt}: order to guard median ${usual.toFixed(0)} p95 ${pct(applied, 0.95).toFixed(0)} ms; aimed success ${share(window).toFixed(0)} %`);
      expect(share(window)).toBeGreaterThan(80);
    }, 30_000);
  }
});

describe('reconnection', () => {
  const fight = () => {
    const net = new SimNet(5);
    net.profile = profiles[0];
    return { net, clients: duel(net) };
  };
  const when = (c: SimClient, since: number, state: string): number => (c.states.find((s) => s.at >= since && s.state === state)?.at ?? Infinity) - since;

  for (const seconds of [3, 8]) {
    it(`takes the seat back after ${seconds} s without any packet`, () => {
      const { net, clients } = fight();
      const [a, b] = clients;
      const code = a.room!.code, from = net.now;
      // Only the second player's cable: the first one keeps playing.
      net.dead = true;
      run(net, clients, seconds * 1000);
      net.dead = false;
      run(net, clients, 8000);
      say(`silent drop ${seconds}s: noticed after ${when(b, from, 'reconnecting')} ms, link ${b.connection.state}`);
      expect(b.connection.state).toBe('open');
      // A short silence is waited out; a long one is given up and dialled again.
      expect(b.states.some((s) => s.at >= from && s.state === 'reconnecting')).toBe(seconds * 1000 > CFG.online.link.silenceTimeout * 1000);
      expect(net.lobby.rooms.get(code)?.seats[1]?.session.link).toBeTruthy();
    }, 30_000);
  }

  it('resumes its seat by token after a cut', () => {
    const { net, clients } = fight();
    const [a] = clients;
    const from = net.now, token = net.lobby.rooms.get(a.room!.code)!.seats[0]!.session.token;
    // The link is cut, the server stays: the seat comes back.
    a.connection.cut();
    run(net, clients, 2000);
    say(`cut: reconnecting ${when(a, from, 'reconnecting').toFixed(0)} ms, open ${when(a, from, 'open').toFixed(0)} ms`);
    expect(a.connection.state).toBe('open');
    expect(net.lobby.rooms.get(a.room!.code)!.seats[0]!.session.token).toBe(token);
    expect(a.replica?.ready).toBe(true);
  }, 30_000);

  for (const seconds of [5, 20]) {
    it(`survives a server restart lasting ${seconds} s`, () => {
      const { net, clients } = fight();
      const [a] = clients;
      const from = net.now, dials = net.dials.length;
      net.restart();
      run(net, clients, seconds * 1000);
      net.up = true;
      const back = net.now;
      run(net, clients, 6000);
      say(`restart ${seconds}s: link ${a.connection.state}, back ${(when(a, from, 'open') - (back - from)).toFixed(0)} ms after the server, ${(net.dials.length - dials) / 2} attempts each, error told: ${a.log.some((m) => m.t === 'error' && m.code === 'resume')}`);
      expect(a.connection.state).toBe('open');
      // The new server knows no token: it says so, and the retries were spaced out.
      expect(a.log.some((m) => m.t === 'error' && m.code === 'resume')).toBe(true);
      const gaps = net.dials.slice(dials).filter((_, k) => k % 2 === 0).map((at, k, all) => (k ? at - all[k - 1] : 0));
      expect(Math.max(...gaps)).toBeGreaterThan(gaps[1] * 1.5);
    }, 30_000);
  }

  it('gives up in the end, and says so', () => {
    const { net, clients } = fight();
    net.restart();
    run(net, clients, (CFG.online.link.giveUpSeconds + 8) * 1000);
    expect(clients[0].connection.state).toBe('lost');
  }, 30_000);

  it('gives the spectator back its fight', () => {
    const { net, clients } = fight();
    const w = new SimClient(net, 'Watcher');
    const all = [...clients, w];
    run(net, all, 1000);
    w.send({ t: 'watch', code: clients[0].room!.code });
    run(net, all, 1000);
    w.connection.cut();
    run(net, all, 3000);
    expect(w.connection.state).toBe('open');
    expect(w.log.filter((m) => m.t === 'watching').length).toBe(2);
    expect(w.replica?.ready).toBe(true);
  }, 30_000);
});
