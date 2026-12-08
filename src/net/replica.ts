// The client's picture of a match. Its own gladiator is predicted from its orders and put back on
// the server's state (then the unanswered orders are played again); the others are shown a little
// in the past, between two snapshots: 100 ms on a steady link, more when snapshots come unevenly.
// No DOM here.
import { predictionEnv } from '../../shared/sim/arena';
import { pushFromBeast } from '../../shared/sim/beast';
import { stepGladiator } from '../../shared/sim/gladiator';
import { CFG } from '../../shared/sim/data';
import { angleDiff, collideArena } from '../../shared/sim/geometry';
import { newIntent, newPlayer, type FxType, type Intent, type Player } from '../../shared/sim/state';
import { unpackSelf, type BallotView, type BeastView, type Fighter, type InputMsg, type PackedEvent, type PackedPeer, type ServerMsg } from '../../shared/net/protocol';

const DT = 1 / 60;
const O = CFG.online;
const KEPT = 20;
/** How fast the delay may change (s per second): it slows or quickens the others by that much. */
const DELAY_UP = 0.15;
const DELAY_DOWN = 0.03;
/** The memory of the latest snapshot fades by this much (s per second). */
const LATE_FADE = 0.04;
/** A correction smaller than this is eased, not jumped (m). */
const SNAP_DISTANCE = 2;

export type Snapshot = Extract<ServerMsg, { t: 'snap' }>;

export interface Peer extends Fighter {
  /** What the view draws. */
  p: Player;
  hp: number;
  alive: boolean;
}

/** Moves the local player makes are shown at once: the server's echo of them is dropped. */
const PREDICTED: ReadonlySet<string> = new Set<FxType>(['swing', 'roll', 'special', 'denied']);

export class Replica {
  readonly peers: Peer[];
  readonly me: Peer | null;
  countdown: number = CFG.online.countdown;
  /** Seconds of fight left before the time limit, by the server's clock. */
  timeLeft: number = CFG.online.matchSeconds;
  /** The crowd's side of the arena, as last told by the server. */
  beast: BeastView | null = null;
  crowd = 0;
  vote: BallotView | null = null;
  /** Offset of the drawn position from the predicted one, fading out. */
  offsetX = 0;
  offsetZ = 0;
  /** Largest correction seen (m), for the measures. */
  correction = 0;
  /** How far in the past the others are shown (s). */
  delay: number = O.interpolation;
  /** Seconds between two snapshots (a spectator gets half as many). */
  private interval = 1 / O.snapshotHz;
  /** How late the latest snapshots have been, compared with the usual best. */
  private late = 0;
  private lastTick = -1;
  private lastArrival = 0;
  private lastSample = -1;
  private readonly env = predictionEnv();
  private readonly pending: InputMsg[] = [];
  private readonly samples: { time: number; ps: PackedPeer[] }[] = [];
  private readonly events: { time: number; e: PackedEvent }[] = [];
  private readonly intent: Intent = newIntent();
  private seq = 0;
  /** Server time minus local time. */
  private clock: number | null = null;

  constructor(fighters: readonly Fighter[], readonly slot: number) {
    this.peers = fighters.map((f) => ({ ...f, p: newPlayer(f.cls, O.maxHp), hp: O.maxHp, alive: true }));
    this.me = this.peers.find((x) => x.slot === slot) ?? null;
  }

  get ready(): boolean { return this.samples.length > 0; }

  /** One local step with these orders; returns the message to send, null if there is nothing to command. */
  input(i: Intent): InputMsg | null {
    const me = this.me;
    if (!me?.alive || !this.ready || this.countdown > 0) return null;
    const msg: InputMsg = { t: 'in', s: ++this.seq, mx: i.moveX, mz: i.moveZ, ax: i.aimX, az: i.aimZ, a: i.attack, b: i.block, r: i.dodge, e: i.special };
    this.pending.push(msg);
    if (this.pending.length > 120) this.pending.shift();
    this.step(msg);
    const decay = Math.exp(-12 * DT);
    this.offsetX *= decay;
    this.offsetZ *= decay;
    return msg;
  }

  private step(msg: InputMsg): void {
    const i = this.intent;
    i.moveX = msg.mx; i.moveZ = msg.mz; i.aimX = msg.ax; i.aimZ = msg.az;
    i.attack = msg.a; i.block = msg.b; i.dodge = msg.r; i.special = msg.e;
    const p = this.me!.p;
    stepGladiator(this.env, p, i, DT);
    // Bodies do not overlap (the server decides who moves; here only oneself is pushed).
    const min = CFG.player.radius * 2;
    for (const other of this.peers) {
      if (other === this.me || !other.alive) continue;
      const dx = p.x - other.p.x, dz = p.z - other.p.z;
      const d = Math.hypot(dx, dz);
      if (d < min && d > 1e-6) { p.x += (dx / d) * (min - d) / 2; p.z += (dz / d) * (min - d) / 2; }
    }
    const beast = this.beast;
    if (beast && beast.action !== 'dead' && p.action !== 'dead') {
      pushFromBeast(p, beast.x, beast.z, beast.kind);
      collideArena(p, CFG.player.radius);
    }
  }

  /** Effects of one's own moves since the last call, from the prediction. */
  drainOwn(play: (type: FxType) => void): void {
    const q = this.env.fx;
    for (let k = 0; k < q.n; k++) play(q.list[k].type);
    q.n = 0;
  }

  snapshot(msg: Snapshot, now: number): void {
    const time = msg.k * DT;
    const seen = time - now;
    // During the betting countdown the match's time stands still: nothing to learn about the link.
    if (msg.k !== this.lastTick) {
      // The clock leans on the snapshots that came quickly; the late ones set the delay instead.
      if (this.clock === null || Math.abs(seen - this.clock) > 0.5) this.clock = seen;
      else this.clock += (seen - this.clock) * (seen > this.clock ? 0.1 : 0.01);
      if (this.lastTick >= 0) {
        if (msg.k > this.lastTick) this.interval = Math.min(2 / O.spectatorHz, (msg.k - this.lastTick) * DT);
        this.late = Math.max(this.clock - seen, this.late - LATE_FADE * (now - this.lastArrival));
      }
    }
    this.lastTick = msg.k;
    this.lastArrival = now;
    this.countdown = msg.cd;
    this.beast = msg.beast;
    this.crowd = msg.crowd;
    this.vote = msg.vote;
    this.timeLeft = Math.max(0, Math.min(CFG.online.matchSeconds, CFG.online.countdown + CFG.online.matchSeconds - time));
    this.samples.push({ time, ps: msg.ps });
    if (this.samples.length > KEPT) this.samples.shift();
    for (const e of msg.ev) this.events.push({ time, e });
    for (const s of msg.ps) {
      const peer = this.peers.find((x) => x.slot === s[0]);
      if (!peer) continue;
      peer.hp = s[4];
      const alive = s[5] !== 'dead';
      if (peer.alive && !alive && peer === this.me) this.pending.length = 0;
      peer.alive = alive;
    }
    if (this.me) this.reconcile(msg);
  }

  private reconcile(msg: Snapshot): void {
    const p = this.me!.p;
    while (this.pending.length > 0 && this.pending[0].s <= msg.ack) this.pending.shift();
    if (!msg.you) return;
    const first = this.samples.length === 1;
    const x = p.x, z = p.z;
    unpackSelf(p, msg.you);
    p.px = p.x; p.pz = p.z;
    // The server has already walked `debt` of these on held orders. Presses are always replayed.
    let walked = msg.debt ?? 0;
    for (const m of this.pending) {
      if (walked > 0 && !m.a && !m.r && !m.e) walked--;
      else this.step(m);
    }
    this.env.fx.n = 0; // replayed moves were already heard
    if (first) return;
    const d = Math.hypot(x - p.x, z - p.z);
    this.correction = Math.max(this.correction, d);
    if (d > SNAP_DISTANCE) { this.offsetX = 0; this.offsetZ = 0; return; }
    this.offsetX += x - p.x;
    this.offsetZ += z - p.z;
  }

  private renderTime(now: number): number {
    return now + (this.clock ?? 0) - this.delay;
  }

  private adapt(now: number): void {
    const dt = this.lastSample < 0 ? 0 : Math.min(0.1, now - this.lastSample);
    this.lastSample = now;
    const wanted = Math.min(O.interpolationMax, Math.max(O.interpolation, this.interval + this.late + O.interpolationMargin));
    this.delay += Math.max(-DELAY_DOWN * dt, Math.min(DELAY_UP * dt, wanted - this.delay));
  }

  /** Poses the others as they were `delay` ago, and one's own death once the server says it. */
  sample(now: number): void {
    if (!this.ready) return;
    this.adapt(now);
    const t = this.renderTime(now);
    const list = this.samples;
    let k = list.length - 1;
    while (k > 0 && list[k].time > t) k--;
    // Past the newest picture, a walk is carried on for a moment from the last two.
    const newest = list[list.length - 1];
    const over = list.length > 1 && t > newest.time ? Math.min(O.extrapolation, t - newest.time) : 0;
    if (over > 0) k = list.length - 2;
    const a = list[k], b = list[Math.min(k + 1, list.length - 1)];
    const span = b.time - a.time;
    const f = span <= 0 ? 0 : over > 0 ? 1 : Math.min(1, Math.max(0, (t - a.time) / span));
    for (const peer of this.peers) {
      if (peer === this.me && peer.alive) continue;
      const s = a.ps.find((x) => x[0] === peer.slot), n = b.ps.find((x) => x[0] === peer.slot);
      if (!s || !n) continue;
      const p = peer.p;
      const same = s[5] === n[5] && s[7] === n[7] && n[6] >= s[6];
      const state = f >= 1 ? n : s;
      const move = over > 0 && n[5] === 'move' && span > 0 ? 1 + over / span : f;
      p.x = p.px = s[1] + (n[1] - s[1]) * move;
      p.z = p.pz = s[2] + (n[2] - s[2]) * move;
      p.heading = s[3] + angleDiff(s[3], n[3]) * f;
      p.hp = state[4];
      p.action = state[5];
      p.t = same ? s[6] + (n[6] - s[6]) * f : state[6] + Math.max(0, t - (f >= 1 ? b.time : a.time));
      p.combo = state[7];
      p.net = state[8];
      p.flash = state[9];
      p.sx = state[10];
      p.sz = state[11];
      p.specialCooldown = state[12];
    }
  }

  /** Events whose moment has come: at once for those about oneself, with the picture for the rest. */
  drain(now: number, play: (e: PackedEvent) => void): void {
    const t = this.renderTime(now);
    for (let k = 0; k < this.events.length; k++) {
      const { time, e } = this.events[k];
      const mine = e[1] === this.slot;
      if (!mine && time > t) continue;
      this.events.splice(k--, 1);
      if (mine && PREDICTED.has(e[0])) continue;
      play(e);
    }
  }
}
