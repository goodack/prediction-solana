/**
 * Postponed / abandoned matches, bookmaker rule: a selection is void if its match isn't played
 * within 48 hours of the original kick-off. A void acca leg counts as won at odds 1.0 (the return
 * is recalculated without it); a void single is refunded.
 */
import type { MarketState } from "../chain/pmamm";
import type { Fixture } from "../feeds/types";
import { LEG_MARGIN } from "../pricing/acca";

export const VOID_AFTER_SECS = 48 * 3600;

/** Is this (pre-match) market void? Needs the fixture from the feed: a missing feed never voids. */
export function isVoid(m: MarketState, f: Fixture | undefined, now: number): boolean {
  if (!f || m.resolved || f.replay) return false;
  const kind = m.parsed?.kind ?? "";
  if (kind.startsWith("GW:")) return false;
  if (f.phase !== "postponed" && f.phase !== "pre") return false; // being played or finished
  return now >= m.endTs + VOID_AFTER_SECS;
}

/** Chance the leg's side was given when its market opened (its fair price). */
export const openingChance = (m: MarketState, side: 1 | 2) => (side === 1 ? m.initialPriceBps / 1e4 : 1 - m.initialPriceBps / 1e4);

/** New acca return with one leg voided: the leg's odds (opening fair price less the acca margin) come out. */
export function payoutWithoutLeg(payout: number, stake: number, chance: number): number {
  const odds = (1 - LEG_MARGIN) / Math.min(Math.max(chance, 0.03), 0.97);
  return Math.max(stake, Math.min(payout, Math.floor(payout / Math.max(odds, 1))));
}
