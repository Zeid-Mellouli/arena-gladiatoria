// A virtual network for the tests: the real client code (Connection, Replica) against the real
// Lobby, on a virtual clock. WebSocket is TCP, so nothing is ever lost or reordered: a "lost"
// packet is a retransmission stall that holds back everything sent after it (head of line).
import { vi } from 'vitest';
import { Connection, type LinkState } from '../../src/net/connection';
import { Replica } from '../../src/net/replica';
import { Lobby, type Link, type Session } from '../../server/lobby';
import { parseClient, type ClientMsg, type ServerMsg } from '../../shared/net/protocol';
import { newStream, rngFloat } from '../../shared/sim/rng';
import { newIntent, type Intent } from '../../shared/sim/state';

export const FRAME = 1000 / 60;

export interface NetProfile {
  /** Round trip in ms (each way gets half). */
  rtt: number;
  /** Extra delay each way, uniform from 0 to this (ms). */
  jitter: number;
  /** Chance for one message to need a retransmission. */
  loss: number;
}

/** Retransmission stall: about one round trip and a half, never under TCP's 200 ms timer. */
export const stall = (p: NetProfile): number => Math.max(200, p.rtt * 1.5);

interface Timer { at: number; every: number; owner: string; run: () => void }

export class SimNet {
  now = 0;
  lobby: Lobby;
  /** The server process is up. */
  up = true;
  /** No packet passes, and no close is noticed (cable pulled). */
  dead = false;
  /** Times a socket was dialled. */
  readonly dials: number[] = [];
  profile: NetProfile = { rtt: 0, jitter: 0, loss: 0 };
  private readonly rng;
  private timers = new Map<number, Timer>();
  private ids = 0;
  private readonly sockets = new Set<SimSocket>();

  constructor(readonly seed = 5) {
    this.rng = newStream(seed);
    this.lobby = new Lobby(seed);
    const net = this;
    vi.stubGlobal('performance', { now: () => net.now });
    vi.stubGlobal('window', {
      setTimeout: (run: () => void, ms: number) => net.timer(run, ms, 0),
      setInterval: (run: () => void, ms: number) => net.timer(run, ms, ms),
      clearTimeout: (id: number) => { net.timers.delete(id); },
      clearInterval: (id: number) => { net.timers.delete(id); },
    });
    const store = new Map<string, string>();
    // One page storage per client: `as(name)` says who is running.
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(net.current + k) ?? null,
      setItem: (k: string, v: string) => { store.set(net.current + k, v); },
    });
    vi.stubGlobal('WebSocket', class extends SimSocket {
      constructor() { super(net, net.current); net.sockets.add(this); net.dials.push(net.now); }
    });
  }

  /** The page whose code is running: each has its own storage. */
  current = '';
  as(who: string): void { this.current = who; }

  timer(run: () => void, ms: number, every: number): number {
    this.timers.set(++this.ids, { at: this.now + ms, every, owner: this.current, run });
    return this.ids;
  }

  /** When a message sent now arrives, after everything sent before it on this pipe. */
  arrival(last: number): number {
    const p = this.profile;
    let delay = p.rtt / 2 + rngFloat(this.rng) * p.jitter;
    if (rngFloat(this.rng) < p.loss) delay += stall(p);
    return Math.max(last, this.now + delay);
  }

  /** One 60 Hz step of the world: due messages and timers, then the server. */
  step(): void {
    this.now += FRAME;
    for (const s of this.sockets) s.deliver();
    for (const [id, t] of this.timers) {
      if (t.at > this.now) continue;
      if (t.every) t.at += t.every;
      else this.timers.delete(id);
      this.as(t.owner);
      t.run();
    }
  }

  restart(): void {
    this.up = false;
    for (const s of this.sockets) s.serverClose(1012);
    this.lobby = new Lobby(this.seed);
  }

  forget(s: SimSocket): void { this.sockets.delete(s); }
}

export class SimSocket {
  static readonly OPEN = 1;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  private readonly up: { at: number; data: string }[] = [];
  private readonly down: { at: number; data: string }[] = [];
  private lastUp = 0;
  private lastDown = 0;
  private session: Session | null = null;
  private readonly link: Link;
  private openAt: number;
  private closeAt = Infinity;
  private closeCode = 1006;
  private serverSide = false;
  private readonly lobby: Lobby;

  constructor(private readonly net: SimNet, private readonly owner: string) {
    this.lobby = net.lobby;
    this.openAt = net.now + net.profile.rtt * 1.5; // TCP then the upgrade
    this.link = {
      send: (msg: ServerMsg) => {
        this.lastDown = this.net.arrival(this.lastDown);
        this.down.push({ at: this.lastDown, data: JSON.stringify(msg) });
      },
      close: () => this.serverClose(4000),
    };
  }

  send(data: string): void {
    this.lastUp = this.net.arrival(this.lastUp);
    this.up.push({ at: this.lastUp, data });
  }

  /** The page closes the socket: on a dead link the close event never comes back. */
  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 2;
    this.closeAt = this.net.now + this.net.profile.rtt;
    this.closeCode = 1005;
  }

  serverClose(code: number): void {
    this.closeAt = Math.min(this.closeAt, this.net.now + this.net.profile.rtt / 2);
    this.closeCode = code;
    this.serverSide = true;
  }

  private dropServer(): void {
    if (this.session) this.lobby.drop(this.session, this.link);
    this.session = null;
  }

  deliver(): void {
    const net = this.net;
    if (net.dead) return;
    net.as(this.owner);
    if (net.now >= this.closeAt) {
      this.readyState = 3;
      net.forget(this);
      this.dropServer();
      this.onclose?.({ code: this.closeCode });
      return;
    }
    if (this.readyState === 0 && net.now >= this.openAt) {
      if (!net.up) { this.serverClose(1006); return; }
      this.readyState = 1;
      this.onopen?.();
    }
    while (this.up.length && this.up[0].at <= net.now && !this.serverSide) {
      const msg = parseClient(this.up.shift()!.data);
      if (!msg) throw new Error('unreadable message');
      if (msg.t === 'hello') this.session = this.lobby.hello(this.link, msg.name, msg.token);
      else if (this.session?.link === this.link) this.lobby.handle(this.session, msg);
    }
    while (this.down.length && this.down[0].at <= net.now && this.readyState === 1) this.onmessage?.({ data: this.down.shift()!.data });
  }
}

/** The page: what src/online/main.ts does with the connection and the replica, without drawing. */
export class SimClient {
  readonly connection: Connection;
  replica: Replica | null = null;
  room: Extract<ServerMsg, { t: 'room' }> | null = null;
  readonly states: { at: number; state: LinkState }[] = [];
  readonly log: ServerMsg[] = [];
  readonly intent: Intent = newIntent();
  /** Position change brought by each snapshot to one's own gladiator (m). */
  readonly corrections: number[] = [];
  /** When each order was sent, by its number. */
  readonly sentAt = new Map<number, number>();

  constructor(private readonly net: SimNet, readonly name: string) {
    net.as(name);
    this.connection = new Connection('ws://sim', (m) => this.receive(m), (state) => this.states.push({ at: net.now, state }));
    this.connection.open(name);
  }

  send(msg: ClientMsg): void { this.connection.send(msg); }

  private receive(msg: ServerMsg): void {
    if (msg.t !== 'snap') this.log.push(msg);
    if (msg.t === 'welcome') { this.replica = null; this.room = null; }
    else if (msg.t === 'room') this.room = msg;
    else if (msg.t === 'start') this.replica = new Replica(msg.players, this.room!.you);
    else if (msg.t === 'watching') this.replica = new Replica(msg.players, -1);
    else if (msg.t === 'snap' && this.replica) {
      const p = this.replica.me?.alive ? this.replica.me.p : null;
      const x = p?.x ?? 0, z = p?.z ?? 0, first = !this.replica.ready;
      this.replica.snapshot(msg, this.net.now / 1000);
      if (p && !first) this.corrections.push(Math.hypot(p.x - x, p.z - z));
    }
  }

  /** One frame: orders out, picture posed. */
  frame(): void {
    const r = this.replica;
    if (!r) return;
    const msg = r.input(this.intent);
    if (msg) { this.sentAt.set(msg.s, this.net.now); this.send(msg); }
    r.drain(this.net.now / 1000, () => {});
    r.sample(this.net.now / 1000);
  }
}

export function run(net: SimNet, clients: readonly SimClient[], ms: number, each?: () => void): void {
  for (let t = 0; t < ms - 1e-6; t += FRAME) {
    net.step();
    each?.();
    for (const c of clients) c.frame();
    net.lobby.tick();
  }
}

/** Two players in a fight (the first one hosts), the countdown over. */
export function duel(net: SimNet): [SimClient, SimClient] {
  const a = new SimClient(net, 'Alba'), b = new SimClient(net, 'Brutus');
  run(net, [a, b], 1000);
  a.send({ t: 'create' });
  run(net, [a, b], 1000);
  b.send({ t: 'join', code: a.room!.code });
  b.send({ t: 'ready', ready: true });
  run(net, [a, b], 1000);
  a.send({ t: 'start' });
  run(net, [a, b], 5000);
  return [a, b];
}
