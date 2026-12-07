// The crowd's say: the ballot that may send a beast, and the gauge the cheers fill. Pure: the server
// feeds it votes and cheers, stepMatch moves its clocks.
import { CFG } from './data';

export type BeastKind = keyof typeof CFG.beasts.kinds;
export type VoteOption = BeastKind | 'nothing';
export const VOTE_OPTIONS: readonly VoteOption[] = ['lion', 'tiger', 'elephant', 'nothing'];
export const isVoteOption = (v: string): v is VoteOption => (VOTE_OPTIONS as readonly string[]).includes(v);

export interface VoteRules { period: number; open: number; firstId: number }

export interface Ballot {
  id: number;
  open: boolean;
  /** Seconds left while open. */
  left: number;
  options: VoteOption[];
  /** Votes per option, in the order of `options`. */
  tally: number[];
  /** Who has voted in this ballot (an opaque key per connection, never sent). */
  voters: Set<string>;
  /** The last closed ballot; `choice` is null for a tie or no vote at all. */
  last: { id: number; choice: VoteOption | null } | null;
}

export function newBallot(firstId = 0): Ballot {
  return { id: firstId, open: false, left: 0, options: [], tally: [], voters: new Set(), last: null };
}

/** The elephant is offered only when the crowd is loud enough at the opening. */
export function openBallot(b: Ballot, gauge: number, seconds: number): void {
  b.id++;
  b.open = true;
  b.left = seconds;
  b.options = VOTE_OPTIONS.filter((o) => o !== 'elephant' || gauge >= CFG.online.gauge.elephantAt);
  b.tally = b.options.map(() => 0);
  b.voters.clear();
}

export type VoteRefusal = 'noVote' | 'voted';

/** null: the vote is counted. */
export function castVote(b: Ballot, id: number, voter: string, option: VoteOption): VoteRefusal | null {
  const k = b.options.indexOf(option);
  if (!b.open || id !== b.id || k < 0) return 'noVote';
  if (b.voters.has(voter)) return 'voted';
  b.voters.add(voter);
  b.tally[k]++;
  return null;
}

/** The single most voted option; null on a tie or without any vote. */
export function winner(options: readonly VoteOption[], tally: readonly number[]): VoteOption | null {
  let best = 0, choice: VoteOption | null = null;
  for (let k = 0; k < options.length; k++) {
    if (tally[k] > best) { best = tally[k]; choice = options[k]; }
    else if (tally[k] === best) choice = null;
  }
  return choice;
}

export function closeBallot(b: Ballot): VoteOption | null {
  const choice = winner(b.options, b.tally);
  b.open = false;
  b.left = 0;
  b.last = { id: b.id, choice };
  return choice;
}

export const cheered = (gauge: number): number => Math.min(CFG.online.gauge.max, gauge + CFG.online.gauge.perCheer);
export const cooled = (gauge: number, dt: number): number => Math.max(0, gauge - CFG.online.gauge.decayPerSec * dt);
