// The spectators' bets: virtual tokens only, kept on the session in memory (nothing paid, nothing
// written). Pure bookkeeping beside the match: it reads the result and never touches the fight.
import { CFG } from '../shared/sim/data';
import type { BetOutcome, BetRank } from '../shared/net/protocol';

export interface BetRules {
  /** Tokens of a new spectator; given back when empty; the most one can hold. */
  start: number; refill: number; cap: number;
  /** One stake. */
  min: number; max: number;
  /** Seconds before a watched fight, then seconds of fighting while bets stay open. */
  countdown: number; open: number;
  /** Seconds between two bet messages of one session. */
  minInterval: number;
  /** Length of the ranking sent to the stands. */
  top: number;
}

export const BET_RULES: BetRules = CFG.online.bet;

export interface Wallet {
  tokens: number;
  /** Stakes not settled yet, over every room. */
  pending: number;
  /** Has bet at least once: kept through a drop, so coming back gives no fresh tokens. */
  bettor: boolean;
  /** Server tick of the last bet message taken (rate limit). */
  lastBet: number;
}

export interface Stake { slot: number; amount: number }

export const newWallet = (rules: BetRules): Wallet => ({ tokens: Math.min(rules.start, rules.cap), pending: 0, bettor: false, lastBet: -Infinity });

/** The most this wallet may stake now. */
export const stakeLimit = (w: Wallet, rules: BetRules): number => Math.min(w.tokens, rules.max);

/** The caller has checked the amount against stakeLimit(). */
export function debit(w: Wallet, amount: number): void {
  w.tokens -= amount;
  w.pending++;
  w.bettor = true;
}

/** `winner`: the winning slot, null to give the stake back. `odds`: fighters at the start. */
export function settle(w: Wallet, stake: Stake, winner: number | null, odds: number, rules: BetRules): BetOutcome {
  const outcome = winner === null ? 'refund' : stake.slot === winner ? 'won' : 'lost';
  const due = outcome === 'won' ? stake.amount * odds : outcome === 'refund' ? stake.amount : 0;
  const payout = Math.max(0, Math.min(due, rules.cap - w.tokens));
  w.tokens += payout;
  w.pending--;
  if (w.tokens === 0 && w.pending === 0) w.tokens = Math.min(rules.refill, rules.cap);
  return { outcome, slot: stake.slot, amount: stake.amount, payout };
}

/** The richest of the stands. */
export function ranked<T extends Wallet & { name: string }>(watchers: Iterable<T>, rules: BetRules): { who: T; rank: Omit<BetRank, 'you'> }[] {
  return [...watchers]
    .sort((a, b) => b.tokens - a.tokens || a.name.localeCompare(b.name))
    .slice(0, rules.top)
    .map((who) => ({ who, rank: { name: who.name, tokens: who.tokens } }));
}
