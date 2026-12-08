// The messages between client and server (JSON). The server trusts nothing: parseClient() builds a
// fresh message from the fields it knows and drops the rest (positions, health, damage...).
import type { Player, PlayerAction } from '../sim/state';
import type { ArenaEventType } from '../sim/arena';
import { isClassId, type ClassId } from '../sim/weapons';
import type { BeastAction } from '../sim/beast';
import { isVoteOption, type BeastKind, type VoteOption } from '../sim/vote';
import { PROTOCOL } from './version';

export { PROTOCOL };
export const DEFAULT_PORT = 8080;
export const MAX_MESSAGE_BYTES = 512;
export const CODE_LENGTH = 5;
/** No I nor O: they read like 1 and 0. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
/** A room's public name in lists (8 hex digits): never the join code, which only its players get. */
export const ROOM_ID = /^[0-9a-f]{8}$/;
export const NAME_LENGTH = 16;

/** One step of a player's orders. `s` numbers them. */
export interface InputMsg {
  t: 'in'; s: number;
  mx: number; mz: number; ax: number; az: number;
  a: boolean; b: boolean; r: boolean; e: boolean; // attack, block (held), roll, special
}

export type ClientMsg =
  | { t: 'hello'; name: string; token: string }
  | { t: 'list' } | { t: 'create'; private?: boolean } | { t: 'leave' }
  // By code: any room. By id: a public one only.
  | { t: 'join'; code: string } | { t: 'join'; id: string }
  | { t: 'class'; cls: ClassId } | { t: 'ready'; ready: boolean } | { t: 'start' } | { t: 'lobby' }
  | InputMsg
  // Spectators (any room, any phase, no code); eliminated players may vote and cheer too.
  | { t: 'fights' } | { t: 'watch'; id: string }
  | { t: 'vote'; ballot: number; option: VoteOption } | { t: 'cheer' }
  // Virtual tokens on the watched fight: spectators only.
  | { t: 'bet'; slot: number; amount: number }
  | { t: 'ping'; n: number };

export type RoomPhase = 'lobby' | 'fight' | 'result';
export interface MemberInfo { slot: number; name: string; cls: ClassId; ready: boolean; connected: boolean }
/** A room a player may enter; a private one asks for its code. */
export interface OpenRoom { id: string; host: string; players: number; private: boolean }
/** A room as the stands list it. `alive`: gladiators standing, 0 outside a fight. */
export interface WatchRoom { id: string; host: string; phase: RoomPhase; private: boolean; players: number; alive: number; spectators: number }
/** The beast on the sand. `telegraph`: the red ring of the coming blow, progress 0 to 1. */
export interface BeastView {
  kind: BeastKind; gate: number; x: number; z: number; heading: number; hp: number; hpMax: number;
  action: BeastAction; t: number; flash: number;
  telegraph: { x: number; z: number; radius: number; progress: number } | null;
}
/** `left`: seconds the ballot stays open; `tally` follows `options`; `last.choice` null: tie or no vote. */
export interface BallotView {
  id: number; open: boolean; left: number; options: VoteOption[]; tally: number[];
  last: { id: number; choice: VoteOption | null } | null;
}
/** How a settled bet ended. `payout`: tokens credited (stake x odds, the stake back, or 0), within the cap. */
export interface BetOutcome { outcome: 'won' | 'lost' | 'refund'; slot: number; amount: number; payout: number }
export interface BetRank { name: string; tokens: number; you: boolean }
export interface Fighter { slot: number; name: string; cls: ClassId }
export interface Rank extends Fighter { place: number; kills: number; dealt: number }

/** Public state of one gladiator: slot, x, z, heading, hp, action, t, combo, net, flash, sx, sz, cooldown. */
export type PackedPeer = [number, number, number, number, number, PlayerAction, number, number, number, number, number, number, number];
export type PackedEvent = [ArenaEventType, number, number, number, number, number]; // type, who, by, x, z, value

export type ErrorCode = 'version' | 'noRoom' | 'full' | 'started' | 'notHost' | 'notReady' | 'tooFew' | 'busy' | 'resume' | 'idle'
  | 'private' | 'tooManyTries' | 'noVote' | 'voted' | 'alive' | 'tooFast'
  | 'betClosed' | 'betPlayer' | 'betPlaced' | 'betSlot' | 'betAmount';

export type ServerMsg =
  | { t: 'welcome'; token: string; v: number; resumed: boolean }
  | { t: 'rooms'; rooms: OpenRoom[] }
  /** To the seated players only: `code` is the room's secret. */
  | { t: 'room'; id: string; code: string; private: boolean; you: number; host: number; phase: RoomPhase; players: MemberInfo[] }
  | { t: 'left' }
  | { t: 'start'; players: Fighter[] }
  /** `debt`: steps the server has walked beyond `ack`, on held orders, while waiting for late ones. */
  | { t: 'snap'; k: number; cd: number; ack: number; debt?: number; you: unknown[] | null; ps: PackedPeer[]; ev: PackedEvent[]; beast: BeastView | null; crowd: number; vote: BallotView }
  | { t: 'result'; ranking: Rank[] }
  | { t: 'fights'; fights: WatchRoom[] }
  /** Sent on watching, on coming back, on each change of a watched lobby, and when a fight starts. */
  | { t: 'watching'; id: string; host: string; private: boolean; phase: RoomPhase; players: Fighter[] }
  /**
   * To each spectator of a room: on watching, at the start, each second while bets are open, when
   * they close, after one's own bet and at the settlement. `left`: seconds the window stays open.
   * `max`: the largest stake allowed now (below `min`: none). `result`: one's bet on the last fight.
   */
  | {
    t: 'bets'; balance: number; open: boolean; left: number; odds: number; min: number; max: number;
    bet: { slot: number; amount: number } | null; result: BetOutcome | null; top: BetRank[];
  }
  /** The vote has been counted. */
  | { t: 'voted'; ballot: number; option: VoteOption }
  | { t: 'error'; code: ErrorCode }
  | { t: 'pong'; n: number };

/** The whole state of one's own gladiator, in this order, so the client can replay from it. */
export const SELF_KEYS = [
  'x', 'z', 'heading', 'kx', 'kz', 'hp', 'stamina', 'sinceSpend', 'action', 't', 'combo', 'comboT', 'buffered', 'rollX', 'rollZ',
  'stun', 'iframes', 'net', 'specialCooldown', 'specialHits', 'sx', 'sz', 'invulnerable', 'denied', 'flash', 'sinceBlock', 'parryReady', 'dodged',
] as const satisfies readonly (keyof Player)[];

export const round = (v: number, digits = 100): number => Math.round(v * digits) / digits;

export function packSelf(p: Player): unknown[] {
  return SELF_KEYS.map((k) => {
    const v = p[k];
    return typeof v === 'number' ? round(v, 1000) : typeof v === 'boolean' ? Number(v) : v;
  });
}

export function unpackSelf(p: Player, data: readonly unknown[]): void {
  const out = p as unknown as Record<string, unknown>;
  SELF_KEYS.forEach((k, i) => { out[k] = typeof out[k] === 'boolean' ? data[i] === 1 : data[i]; });
}

export function cleanName(raw: string): string {
  // Cut by characters, never through one; runs of spaces count as one.
  const s = [...raw.replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/ +/g, ' ').trim()].slice(0, NAME_LENGTH).join('').trim();
  return s || 'Gladiateur';
}

const num = (v: unknown, limit: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-limit, Math.min(limit, v)) : null;
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);

const roomId = (v: unknown): string | null => (typeof v === 'string' && ROOM_ID.test(v) ? v : null);

/** null: not a message the server understands. */
export function parseClient(raw: string): ClientMsg | null {
  if (raw.length > MAX_MESSAGE_BYTES) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const m = data as Record<string, unknown>;
  switch (m.t) {
    case 'hello': {
      const name = str(m.name, 64), token = str(m.token, 64);
      return m.v === PROTOCOL && name !== null && token !== null ? { t: 'hello', name: cleanName(name), token } : null;
    }
    case 'list': case 'leave': case 'start': case 'lobby': case 'fights': case 'cheer':
      return { t: m.t };
    case 'create':
      // Anything but a boolean is refused: a room meant to be private must never open as public.
      if (m.private !== undefined && typeof m.private !== 'boolean') return null;
      return { t: 'create', private: m.private === true };
    case 'join': {
      if (m.code === undefined) {
        const id = roomId(m.id);
        return id ? { t: 'join', id } : null;
      }
      const code = str(m.code, CODE_LENGTH)?.toUpperCase();
      return code && code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? { t: 'join', code } : null;
    }
    case 'watch': {
      const id = roomId(m.id);
      return id ? { t: 'watch', id } : null;
    }
    case 'vote': {
      const ballot = num(m.ballot, 1e9), option = str(m.option, 16);
      return ballot !== null && Number.isInteger(ballot) && option !== null && isVoteOption(option) ? { t: 'vote', ballot, option } : null;
    }
    case 'bet': {
      // Whole numbers only, as sent: nothing is rounded or clamped into a stake.
      const { slot, amount } = m;
      if (typeof slot !== 'number' || typeof amount !== 'number' || !Number.isSafeInteger(slot) || !Number.isSafeInteger(amount)) return null;
      return { t: 'bet', slot, amount };
    }
    case 'class': {
      const cls = str(m.cls, 32);
      return cls !== null && isClassId(cls) ? { t: 'class', cls } : null;
    }
    case 'ready':
      return typeof m.ready === 'boolean' ? { t: 'ready', ready: m.ready } : null;
    case 'in': {
      const s = num(m.s, 1e9), mx = num(m.mx, 1), mz = num(m.mz, 1), ax = num(m.ax, 100), az = num(m.az, 100);
      if (s === null || mx === null || mz === null || ax === null || az === null) return null;
      // A diagonal is no faster than a straight line.
      const len = Math.max(1, Math.hypot(mx, mz));
      return { t: 'in', s: Math.floor(s), mx: mx / len, mz: mz / len, ax, az, a: m.a === true, b: m.b === true, r: m.r === true, e: m.e === true };
    }
    case 'ping': {
      const n = num(m.n, 1e12);
      return n === null ? null : { t: 'ping', n };
    }
    default:
      return null;
  }
}
