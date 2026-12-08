// Rooms and matches, without sockets: sessions send parsed messages, tick() advances 1/60 s.
// The server is the only authority; a client gives nothing but its orders.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { CFG } from '../shared/sim/data';
import { cheer, eliminate, newMatch, places, ranking, stepMatch, type Match } from '../shared/sim/arena';
import { beastStats, beastWindup } from '../shared/sim/beast';
import { castVote, type VoteOption } from '../shared/sim/vote';
import { newIntent, type Intent } from '../shared/sim/state';
import { CLASS_IDS, DEFAULT_CLASS, type ClassId } from '../shared/sim/weapons';
import {
  CODE_ALPHABET, CODE_LENGTH, PROTOCOL, packSelf, round,
  type BallotView, type BeastView, type ClientMsg, type ErrorCode, type WatchRoom, type Fighter, type InputMsg, type OpenRoom, type PackedEvent, type PackedPeer, type Rank, type RoomPhase, type ServerMsg,
} from '../shared/net/protocol';
import type { BetOutcome } from '../shared/net/protocol';
import { BET_RULES, debit, newWallet, ranked, settle, stakeLimit, type BetRules, type Stake, type Wallet } from './bets';

const O = CFG.online;
export const DT = 1 / 60;
const SNAP_EVERY = Math.round(60 / O.snapshotHz);
const WATCH_EVERY = Math.round(60 / O.spectatorHz);
const VOTE_GAP = Math.round(O.vote.minInterval * 60);
const CHEER_GAP = Math.round(O.gauge.minInterval * 60);
const GRACE_TICKS = O.reconnectSeconds * 60;
const SILENCE_TICKS = Math.round(O.inputSilence * 60);
const DRAIN_TICKS = Math.round(O.inputDrainSeconds * 60);
const TRY_TICKS = O.codeTries.windowSeconds * 60;

/** Wrong codes given since tick `since`. */
interface Tries { count: number; since: number }
const spent = (t: Tries, now: number, max: number): boolean => now - t.since < TRY_TICKS && t.count >= max;
function miss(t: Tries, now: number): void {
  if (now - t.since >= TRY_TICKS) { t.count = 0; t.since = now; }
  t.count++;
}

export interface LobbyLimits {
  maxRooms?: number;
  maxSpectators?: number;
  /** A room with no fight and no action for this long is closed. */
  roomIdleSeconds?: number;
  /** Other bet settings than data/config.json (tests). */
  bet?: Partial<BetRules>;
  log?: (line: string) => void;
}

export interface Link {
  send(msg: ServerMsg): void;
  close(): void;
}

export interface Session extends Wallet {
  token: string;
  name: string;
  link: Link | null;
  room: Room | null;
  slot: number;
  /** Ticks since the link was lost. */
  lost: number;
  /** The room being watched; never set together with `room`. */
  watch: Room | null;
  /** Has voted at least once: kept through a drop, so coming back gives no second vote. */
  voted: boolean;
  /** Server ticks of the last vote and cheer taken (rate limits). */
  lastVote: number;
  lastCheer: number;
  /** Wrong join codes of this session, and of its network address ('' : unknown). */
  tries: Tries;
  address: string;
}

interface Seat {
  session: Session;
  cls: ClassId;
  ready: boolean;
  queue: InputMsg[];
  intent: Intent;
  lastSeq: number;
  ack: number;
  silent: number;
  /** Steps already walked on held orders: as many late orders are not walked a second time. */
  debt: number;
  /** Shortest queue left, and ticks counted, in the current drain window. */
  low: number;
  window: number;
}

/** The oldest order goes unplayed; its presses stay. */
function skip(queue: InputMsg[]): void {
  const old = queue.shift()!;
  const next = queue[0];
  next.a ||= old.a; next.r ||= old.r; next.e ||= old.e;
}

export interface Room {
  /** Public: shown in the lists, enough to watch, and to join if the room is public. */
  id: string;
  /** Secret: sent to the seated players only, never to the stands, the lists or the logs. */
  code: string;
  private: boolean;
  phase: RoomPhase;
  seats: (Seat | null)[];
  host: number;
  match: Match | null;
  /** The current match's players, kept even if one leaves. */
  fighters: Fighter[];
  result: Rank[];
  events: PackedEvent[];
  /** The spectators, and the events they have not been sent yet. */
  watchers: Set<Session>;
  watchEvents: PackedEvent[];
  /** Ticks after the last blow, so the fall is seen before the result. */
  after: number;
  /** Ticks without any action from a seat, outside a fight. */
  idle: number;
  /** Ticks of the betting countdown still to run: the match does not move meanwhile. */
  hold: number;
  /** Ticks the bets of this fight stay open. */
  betLeft: number;
  /** Open stakes and settled ones, by spectator, for the current or last fight. */
  bets: Map<Session, Stake>;
  outcomes: Map<Session, BetOutcome>;
  /** Who was seated when the fight started: they never bet on it, even after leaving their seat. */
  played: Set<Session>;
  /** Decided by a departure while bets were open: they are given back. */
  voided: boolean;
}

export class Lobby {
  /** By join code. */
  readonly rooms = new Map<string, Room>();
  /** Wrong codes by network address: a new connection does not give new tries. */
  private readonly addresses = new Map<string, Tries>();
  private readonly sessions = new Map<string, Session>();
  private readonly intents: (Intent | undefined)[] = [];
  private matches = 0;

  private now = 0;

  private readonly maxRooms: number;
  private readonly maxSpectators: number;
  private readonly idleTicks: number;
  private readonly bet: BetRules;
  private readonly log: (line: string) => void;

  /** `seed`: fixes every match's draw; `vote`: other ballot clocks (tests). */
  constructor(private readonly seed?: number, private readonly vote: { period?: number; open?: number } = {}, limits: LobbyLimits = {}) {
    this.maxRooms = limits.maxRooms ?? O.maxRooms;
    this.maxSpectators = limits.maxSpectators ?? O.maxSpectators;
    this.idleTicks = (limits.roomIdleSeconds ?? O.roomIdleSeconds) * 60;
    this.log = limits.log ?? (() => {});
    this.bet = { ...BET_RULES, ...limits.bet };
  }

  get sessionCount(): number { return this.sessions.size; }

  /** The first message of a link. Returns its session, new or taken back with the token. */
  hello(link: Link, name: string, token: string, address = ''): Session {
    let s = token ? this.sessions.get(token) : undefined;
    const resumed = s !== undefined;
    if (s) {
      const old = s.link;
      s.link = link;
      old?.close();
    } else {
      s = { token: randomUUID(), name, link, room: null, slot: -1, lost: 0, watch: null, voted: false, lastVote: -VOTE_GAP, lastCheer: -CHEER_GAP, tries: { count: 0, since: 0 }, address, ...newWallet(this.bet) };
      this.sessions.set(s.token, s);
    }
    s.lost = 0;
    s.address = address;
    if (!s.room) s.name = name;
    link.send({ t: 'welcome', token: s.token, v: PROTOCOL, resumed });
    const room = s.room;
    if (room) {
      room.idle = 0;
      const seat = room.seats[s.slot]!;
      // A new page restarts its numbering.
      seat.lastSeq = 0; seat.ack = 0; seat.queue.length = 0; seat.debt = 0;
      this.sendRoom(room);
      if (room.phase !== 'lobby') link.send({ t: 'start', players: room.fighters });
      if (room.phase === 'result') link.send({ t: 'result', ranking: room.result });
    } else if (s.watch) {
      this.sendWatching(s, s.watch);
    } else {
      if (token && !resumed) this.error(s, 'resume');
      link.send({ t: 'rooms', rooms: this.openRooms() });
    }
    return s;
  }

  /** The link dropped: a seat is kept for a while. */
  drop(s: Session, link: Link): void {
    if (s.link !== link) return;
    s.link = null;
    s.lost = 0;
    if (s.room) this.sendRoom(s.room);
    else if (!s.watch && !s.voted && !s.bettor) this.sessions.delete(s.token);
  }

  handle(s: Session, msg: ClientMsg): void {
    const room = s.room;
    if (room && msg.t !== 'ping' && msg.t !== 'list' && msg.t !== 'fights') room.idle = 0;
    switch (msg.t) {
      case 'list':
        s.link?.send({ t: 'rooms', rooms: this.openRooms() });
        break;
      case 'create':
        if (room || s.watch) this.error(s, 'busy');
        else if (this.rooms.size >= this.maxRooms) this.error(s, 'full');
        else this.join(s, this.createRoom(msg.private === true));
        break;
      case 'join': {
        if (room || s.watch) { this.error(s, 'busy'); break; }
        let target: Room | undefined;
        if ('code' in msg) {
          // Blocked: even the right code is refused, or guessing would simply go on.
          if (this.blocked(s)) { this.error(s, 'tooManyTries'); break; }
          target = this.rooms.get(msg.code);
          if (!target) this.wrongCode(s);
        } else {
          target = this.byId(msg.id);
          if (target?.private) { this.error(s, 'private'); break; }
        }
        if (!target) this.error(s, 'noRoom');
        else if (target.phase !== 'lobby') this.error(s, 'started');
        else if (target.seats.every((x) => x !== null)) this.error(s, 'full');
        else this.join(s, target);
        break;
      }
      case 'leave':
        if (room) this.remove(s);
        this.unwatch(s);
        s.link?.send({ t: 'left' });
        s.link?.send({ t: 'rooms', rooms: this.openRooms() });
        break;
      case 'class':
        if (room?.phase === 'lobby') { room.seats[s.slot]!.cls = msg.cls; this.sendRoom(room); }
        break;
      case 'ready':
        if (room?.phase === 'lobby') { room.seats[s.slot]!.ready = msg.ready; this.sendRoom(room); }
        break;
      case 'start':
        if (room?.phase === 'lobby') this.start(s, room);
        break;
      case 'lobby':
        if (room?.phase !== 'result') break;
        if (s.slot !== room.host) { this.error(s, 'notHost'); break; }
        room.phase = 'lobby';
        room.match = null;
        for (const seat of room.seats) if (seat) seat.ready = false;
        this.sendRoom(room);
        break;
      case 'in': {
        const seat = room?.phase === 'fight' ? room.seats[s.slot] : null;
        if (!seat || msg.s <= seat.lastSeq) break;
        seat.lastSeq = msg.s;
        seat.queue.push({ ...msg });
        // Too far behind (a burst after a stall): the oldest go.
        while (seat.queue.length > O.inputQueue) {
          skip(seat.queue);
          if (seat.debt > 0) seat.debt--;
        }
        break;
      }
      case 'fights':
        s.link?.send({ t: 'fights', fights: this.watchableRooms() });
        break;
      case 'watch': {
        const target = this.byId(msg.id);
        if (room) this.error(s, 'busy');
        else if (!target) this.error(s, 'noRoom');
        else if (s.watch !== target && target.watchers.size >= this.maxSpectators) this.error(s, 'full');
        else {
          this.unwatch(s);
          s.watch = target;
          target.watchers.add(s);
          this.sendWatching(s, target);
        }
        break;
      }
      case 'vote':
        this.ballot(s, msg.ballot, msg.option);
        break;
      case 'cheer': {
        const match = this.stands(s);
        // Nothing moves the fight during the betting countdown, cheers included.
        if (!match || (s.watch ?? s.room)!.hold > 0 || this.now - s.lastCheer < CHEER_GAP) break;
        s.lastCheer = this.now;
        cheer(match);
        break;
      }
      case 'bet':
        this.placeBet(s, msg.slot, msg.amount);
        break;
      case 'ping':
        s.link?.send({ t: 'pong', n: msg.n });
        break;
      case 'hello':
        break;
    }
  }

  openRooms(): OpenRoom[] {
    const list: OpenRoom[] = [];
    for (const room of this.rooms.values()) {
      const players = room.seats.filter((x) => x !== null).length;
      if (room.phase === 'lobby' && players < O.maxPlayers) list.push({ id: room.id, players, host: this.hostName(room), private: room.private });
    }
    return list;
  }

  /** Every room, whatever its phase: the stands need no code. */
  watchableRooms(): WatchRoom[] {
    const list: WatchRoom[] = [];
    for (const room of this.rooms.values()) {
      list.push({
        id: room.id, host: this.hostName(room), phase: room.phase, private: room.private,
        players: room.seats.filter((x) => x !== null).length,
        alive: room.phase === 'fight' ? room.match!.list.filter((g) => g.alive).length : 0,
        spectators: room.watchers.size,
      });
    }
    return list;
  }

  private hostName(room: Room): string {
    return room.seats[room.host]?.session.name ?? '';
  }

  private byId(id: string): Room | undefined {
    for (const room of this.rooms.values()) if (room.id === id) return room;
    return undefined;
  }

  private blocked(s: Session): boolean {
    const shared = this.addresses.get(s.address);
    return spent(s.tries, this.now, O.codeTries.max) || (shared !== undefined && spent(shared, this.now, O.codeTries.maxPerAddress));
  }

  private wrongCode(s: Session): void {
    miss(s.tries, this.now);
    if (!s.address) return;
    let shared = this.addresses.get(s.address);
    if (!shared) this.addresses.set(s.address, (shared = { count: 0, since: this.now }));
    miss(shared, this.now);
  }

  /** The fight this session may vote and cheer in: watched, or fought and lost. The living are refused. */
  private stands(s: Session): Match | null {
    const room = s.watch ?? s.room;
    if (!room || room.phase !== 'fight' || room.match!.over) return null;
    if (s.room && room.match!.list.some((g) => g.slot === s.slot && g.alive)) { this.error(s, 'alive'); return null; }
    return room.match;
  }

  private ballot(s: Session, id: number, option: VoteOption): void {
    if (this.now - s.lastVote < VOTE_GAP) { this.error(s, 'tooFast'); return; }
    s.lastVote = this.now;
    const match = this.stands(s);
    if (!match) return;
    const refused = castVote(match.ballot, id, s.token, option);
    if (refused) { this.error(s, refused); return; }
    s.voted = true;
    s.link?.send({ t: 'voted', ballot: id, option });
  }

  private betsOpen(room: Room): boolean {
    return room.phase === 'fight' && room.betLeft > 0 && !room.match!.over;
  }

  private placeBet(s: Session, slot: number, amount: number): void {
    if (this.now - s.lastBet < this.bet.minInterval * 60) { this.error(s, 'tooFast'); return; }
    s.lastBet = this.now;
    const room = s.watch;
    if (s.room || room?.played.has(s)) this.error(s, 'betPlayer');
    else if (!room || !this.betsOpen(room)) this.error(s, 'betClosed');
    else if (room.bets.has(s)) this.error(s, 'betPlaced');
    else if (!room.match!.list.some((g) => g.slot === slot && g.alive)) this.error(s, 'betSlot');
    else if (amount < this.bet.min || amount > stakeLimit(s, this.bet)) this.error(s, 'betAmount');
    else {
      debit(s, amount);
      room.bets.set(s, { slot, amount });
      this.sendBets(room, [s]);
    }
  }

  /** Pays or gives back every open stake of the room. `winner` null: given back. */
  private settleBets(room: Room, winner: number | null): void {
    for (const [s, stake] of room.bets) room.outcomes.set(s, settle(s, stake, winner, room.fighters.length, this.bet));
    room.bets.clear();
    room.betLeft = 0;
  }

  private sendBets(room: Room, to: Iterable<Session> = room.watchers): void {
    if (!room.watchers.size) return;
    const top = ranked(room.watchers, this.bet);
    const open = this.betsOpen(room);
    const left = open ? round(room.betLeft / 60, 10) : 0;
    for (const s of to) {
      const stake = room.bets.get(s);
      s.link?.send({
        t: 'bets', balance: s.tokens, open, left, odds: room.phase === 'lobby' ? 0 : room.fighters.length,
        min: this.bet.min, max: stakeLimit(s, this.bet),
        bet: stake ? { slot: stake.slot, amount: stake.amount } : null,
        result: room.outcomes.get(s) ?? null,
        top: top.map((x) => ({ ...x.rank, you: x.who === s })),
      });
    }
  }

  /** A session gone for good: no room keeps hold of it. Its open stakes go with its tokens. */
  private forget(s: Session): void {
    for (const room of this.rooms.values()) {
      room.bets.delete(s);
      room.outcomes.delete(s);
      room.played.delete(s);
    }
    this.sessions.delete(s.token);
  }

  private unwatch(s: Session): void {
    s.watch?.watchers.delete(s);
    s.watch = null;
  }

  private sendWatching(s: Session, room: Room): void {
    // In the lobby the last fight's list is stale: the seats say who is there.
    const players = room.phase === 'lobby'
      ? room.seats.flatMap((x, slot) => (x ? [{ slot, name: x.session.name, cls: x.cls }] : []))
      : room.fighters;
    s.link?.send({ t: 'watching', id: room.id, host: this.hostName(room), private: room.private, phase: room.phase, players });
    if (room.phase === 'result') s.link?.send({ t: 'result', ranking: room.result });
    this.sendBets(room, [s]);
  }

  private createRoom(hidden: boolean): Room {
    let id = '';
    do id = randomBytes(4).toString('hex');
    while (this.byId(id));
    let code = '';
    do code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    while (this.rooms.has(code));
    const room: Room = { id, code, private: hidden, phase: 'lobby', seats: Array<Seat | null>(O.maxPlayers).fill(null), host: 0, match: null, fighters: [], result: [], events: [], watchers: new Set(), watchEvents: [], after: 0, idle: 0, hold: 0, betLeft: 0, bets: new Map(), outcomes: new Map(), played: new Set(), voided: false };
    this.rooms.set(code, room);
    this.log(`[room] opened rooms=${this.rooms.size}`);
    return room;
  }

  private join(s: Session, room: Room): void {
    const empty = room.seats.every((x) => x === null);
    room.idle = 0;
    const slot = room.seats.indexOf(null);
    // Two players may share a class; the first free one is only a suggestion.
    const used = new Set(room.seats.map((x) => x?.cls));
    const cls = CLASS_IDS.find((c) => !used.has(c)) ?? DEFAULT_CLASS;
    room.seats[slot] = { session: s, cls, ready: false, queue: [], intent: newIntent(), lastSeq: 0, ack: 0, silent: 0, debt: 0, low: Infinity, window: 0 };
    if (empty) room.host = slot;
    s.room = room;
    s.slot = slot;
    this.sendRoom(room);
  }

  /** The seat is freed; in a fight its gladiator falls. */
  private remove(s: Session): void {
    const room = s.room!;
    const g = room.match?.list.find((x) => x.slot === s.slot);
    if (room.phase === 'fight' && g) {
      const decided = room.match!.over;
      eliminate(room.match!, g, null);
      if (!decided && room.match!.over && room.betLeft > 0) room.voided = true;
    }
    room.seats[s.slot] = null;
    s.room = null;
    s.slot = -1;
    const next = room.seats.findIndex((x) => x !== null);
    if (next < 0) {
      this.discard(room, 'empty');
      return;
    }
    if (!room.seats[room.host]) room.host = next;
    this.sendRoom(room);
  }

  private discard(room: Room, why: string): void {
    this.rooms.delete(room.code);
    if (room.bets.size) {
      this.settleBets(room, null);
      this.sendBets(room);
    }
    for (const w of room.watchers) { w.watch = null; w.link?.send({ t: 'left' }); }
    room.watchers.clear();
    this.log(`[room] closed (${why}) rooms=${this.rooms.size}`);
  }

  /** Players still connected but doing nothing: they are sent back to the menu. */
  private expire(room: Room): void {
    for (const seat of room.seats) {
      if (!seat) continue;
      const s = seat.session;
      s.room = null;
      s.slot = -1;
      s.link?.send({ t: 'left' });
      this.error(s, 'idle');
    }
    room.seats.fill(null);
    this.discard(room, 'idle');
  }

  private start(s: Session, room: Room): void {
    if (s.slot !== room.host) { this.error(s, 'notHost'); return; }
    const seats = room.seats.filter((x): x is Seat => x !== null && x.session.link !== null);
    if (seats.length < O.minPlayers) { this.error(s, 'tooFew'); return; }
    if (room.seats.some((x) => x !== null && x.session.slot !== room.host && !x.ready)) { this.error(s, 'notReady'); return; }
    const seed = this.seed !== undefined ? this.seed + this.matches : randomInt(2 ** 31);
    this.matches++;
    room.fighters = seats.map((x) => ({ slot: x.session.slot, name: x.session.name, cls: x.cls }));
    // Ballot numbers never repeat from one fight to the next.
    room.match = newMatch(seed, room.fighters, {
      ...this.vote, firstId: this.matches * 1000,
      // Open a little longer than shown, so a click on the last moment still arrives in time.
      open: (this.vote.open ?? O.vote.open) + O.vote.grace,
    });
    room.phase = 'fight';
    room.result = [];
    room.events = [];
    room.watchEvents = [];
    room.after = 0;
    // With somebody in the stands, the bets get a countdown of their own before the usual one.
    room.hold = [...room.watchers].some((w) => w.link) ? Math.round(this.bet.countdown * 60) : 0;
    room.betLeft = room.hold + Math.round((O.countdown + this.bet.open) * 60);
    room.bets.clear();
    room.outcomes.clear();
    room.played = new Set(room.seats.flatMap((x) => (x ? [x.session] : [])));
    room.voided = false;
    this.log(`[room] fight started players=${seats.length}`);
    for (const seat of seats) {
      seat.queue.length = 0;
      seat.lastSeq = 0; seat.ack = 0; seat.silent = 0; seat.debt = 0; seat.low = Infinity; seat.window = 0;
      seat.intent = newIntent();
    }
    this.sendRoom(room);
    for (const seat of room.seats) seat?.session.link?.send({ t: 'start', players: room.fighters });
    for (const w of room.watchers) this.sendWatching(w, room);
  }

  /** One fixed step of the whole server. */
  tick(): void {
    this.now++;
    if (this.now % TRY_TICKS === 0) for (const [address, t] of this.addresses) if (this.now - t.since >= TRY_TICKS) this.addresses.delete(address);
    for (const s of this.sessions.values()) {
      if (s.link) continue;
      if (++s.lost >= GRACE_TICKS) {
        if (s.room) this.remove(s);
        this.unwatch(s);
        this.forget(s);
      }
    }
    for (const room of this.rooms.values()) {
      if (room.phase === 'fight') this.tickFight(room);
      else if (++room.idle >= this.idleTicks) this.expire(room);
    }
  }

  private tickFight(room: Room): void {
    // The countdown is dropped if the fight is already decided.
    if (room.match!.over) room.hold = 0;
    const refresh = room.betLeft > 0 && --room.betLeft % 60 === 0;
    if (room.hold > 0) {
      // The match waits, untouched; its picture goes out with the longer countdown.
      room.hold--;
      this.collectEvents(room);
      if (room.hold % SNAP_EVERY === 0) this.sendSnap(room);
      if (room.hold % WATCH_EVERY === 0) this.sendWatchSnap(room);
    } else this.stepRoom(room);
    // finish() has already told the stands if the fight has just ended.
    if (refresh && room.phase === 'fight') this.sendBets(room);
  }

  private collectEvents(room: Room): void {
    const m = room.match!;
    for (const e of m.events) {
      const packed: PackedEvent = [e.type, e.who, e.by, round(e.x), round(e.z), e.value];
      room.events.push(packed);
      if (room.watchers.size) room.watchEvents.push(packed);
    }
    m.events.length = 0;
  }

  private stepRoom(room: Room): void {
    const m = room.match!;
    this.intents.length = 0;
    for (let slot = 0; slot < room.seats.length; slot++) {
      const seat = room.seats[slot];
      if (!seat) continue;
      const i = seat.intent;
      // A late burst: what was already walked is skipped, down to a small buffer against jitter.
      while (seat.debt > 0 && seat.queue.length > O.inputBuffer) { skip(seat.queue); seat.debt--; }
      const msg = seat.queue.shift();
      if (msg) {
        seat.silent = 0;
        seat.ack = msg.s;
        i.moveX = msg.mx; i.moveZ = msg.mz; i.aimX = msg.ax; i.aimZ = msg.az;
        i.attack = msg.a; i.block = msg.b; i.dodge = msg.r; i.special = msg.e;
      } else {
        // A late packet: held orders go on for a moment, presses do not.
        i.attack = i.dodge = i.special = false;
        if (++seat.silent > SILENCE_TICKS) { i.moveX = 0; i.moveZ = 0; i.block = false; }
        else if (seat.lastSeq > 0) seat.debt = Math.min(SILENCE_TICKS, seat.debt + 1);
      }
      // A queue that never ran short for a whole window is only delay: one order less.
      seat.low = Math.min(seat.low, seat.queue.length);
      if (++seat.window >= DRAIN_TICKS) {
        if (seat.low > 0) seat.debt = 0;
        if (seat.low > 1) skip(seat.queue);
        seat.low = Infinity; seat.window = 0;
      }
      this.intents[slot] = i;
    }
    stepMatch(m, this.intents, DT);
    this.collectEvents(room);
    if (m.over) room.after++;
    const done = room.after >= CFG.flow.defeatDelay * 60;
    if (m.tick % SNAP_EVERY === 0 || done) this.sendSnap(room);
    if (m.tick % WATCH_EVERY === 0 || done) this.sendWatchSnap(room);
    if (done) this.finish(room);
  }

  /** What a snapshot shows to everybody. */
  private picture(room: Room) {
    const m = room.match!;
    const ps = m.list.map((g): PackedPeer => {
      const p = g.p;
      return [g.slot, round(p.x), round(p.z), round(p.heading), Math.ceil(p.hp), p.action, round(p.t), p.combo, round(p.net), round(p.flash), round(p.sx), round(p.sz), round(p.specialCooldown, 10)];
    });
    const b = m.beast;
    const beast: BeastView | null = b && {
      kind: b.kind, gate: b.gate, x: round(b.x), z: round(b.z), heading: round(b.heading), hp: Math.ceil(b.hp), hpMax: b.hpMax,
      action: b.action, t: round(b.t), flash: round(b.flash),
      telegraph: b.action === 'windup'
        ? { x: round(b.ringX), z: round(b.ringZ), radius: beastStats(b.kind).strikeRadius, progress: round(Math.min(1, b.t / beastWindup(b.kind))) }
        : null,
    };
    const v = m.ballot;
    const vote: BallotView = { id: v.id, open: v.open, left: round(Math.max(0, v.left - O.vote.grace)), options: v.options, tally: v.tally, last: v.last };
    return { t: 'snap' as const, k: m.tick, cd: round(m.countdown + room.hold / 60), ps, beast, crowd: round(m.gauge, 10), vote };
  }

  private sendSnap(room: Room): void {
    const m = room.match!;
    const shown = this.picture(room);
    for (const seat of room.seats) {
      if (!seat?.session.link) continue;
      const g = m.list.find((x) => x.slot === seat.session.slot);
      seat.session.link.send({ ...shown, ack: seat.ack, debt: seat.debt, you: g?.alive ? packSelf(g.p) : null, ev: room.events });
    }
    room.events = [];
  }

  private sendWatchSnap(room: Room): void {
    if (room.watchers.size) {
      const msg: ServerMsg = { ...this.picture(room), ack: 0, debt: 0, you: null, ev: room.watchEvents };
      for (const w of room.watchers) w.link?.send(msg);
    }
    room.watchEvents = [];
  }

  private finish(room: Room): void {
    room.phase = 'result';
    room.idle = 0;
    this.log(`[room] fight over seconds=${Math.round(room.match!.tick / 60)}`);
    const order = ranking(room.match!);
    const place = places(order);
    room.result = order.map((g, i) => ({
      ...room.fighters.find((x) => x.slot === g.slot)!, place: place[i], kills: g.kills, dealt: Math.round(g.dealt),
    }));
    // One first place wins; a shared one, or a fight given up while bets were open, pays back.
    const first = room.result.filter((r) => r.place === 1);
    this.settleBets(room, !room.voided && first.length === 1 ? first[0].slot : null);
    this.sendRoom(room);
    this.broadcast(room, { t: 'result', ranking: room.result });
    this.sendBets(room);
  }

  private error(s: Session, code: ErrorCode): void {
    s.link?.send({ t: 'error', code });
  }

  private broadcast(room: Room, msg: ServerMsg): void {
    for (const seat of room.seats) seat?.session.link?.send(msg);
    for (const w of room.watchers) w.link?.send(msg);
  }

  private sendRoom(room: Room): void {
    const players = room.seats.flatMap((x, slot) => (x ? [{ slot, name: x.session.name, cls: x.cls, ready: x.ready, connected: x.session.link !== null }] : []));
    room.seats.forEach((seat, slot) => seat?.session.link?.send({ t: 'room', id: room.id, code: room.code, private: room.private, you: slot, host: room.host, phase: room.phase, players }));
    // The stands follow the lobby too; a fight reaches them through its start and its snapshots.
    if (room.phase === 'lobby') for (const w of room.watchers) this.sendWatching(w, room);
  }
}
