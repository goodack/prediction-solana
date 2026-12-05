/**
 * What goal suspension is worth (pure simulation over real goals).
 *
 * Each in-play goal window is a pm-AMM market seeded with `seed` at its fair price p (Poisson on
 * the match's expected goals). Once a goal is in, the window's outcome is certain: anyone who
 * knows can buy YES until the price is ~1, and the pool (the market's only LP) loses what they
 * extract. We compute that maximum extraction on the pm-AMM curve, then compare:
 *   OFF  the window stays open after the goal until it ends: everyone who has seen the goal,
 *        including our own users looking at the live score, can take it.
 *   ON   our loop suspends at feed time (ESPN lag, measured 40–100 s): app users and anyone on
 *        a feed no faster than ours get nothing; only someone ahead of our feed (watching the
 *        stadium/TV) can still trade the AMM directly in that gap.
 */
import { capitalPhi, estimateSwapOutput, phi, phiInv, poolValue } from "@pm-amm/sdk/math";
import { windowProb } from "../feeds/fair";

export const FEE = 0.02;

export function ammFor(p: number, seed: number) {
  const u = phiInv(Math.min(Math.max(p, 0.01), 0.99));
  const l = seed / poolValue(p, 1);
  return { x: l * (u * capitalPhi(u) + phi(u) - u), y: l * (u * capitalPhi(u) + phi(u)), l };
}

/**
 * A goal window once the goal is in (YES certain). The pool, as the market's liquidity, holds more
 * YES than NO, so left alone it ends with x YES tokens (pool result x − seed, a gain). A trader who
 * knows buys YES until the price is `cap`, leaving the pool x' (pool result x' − seed).
 */
export function goalWindow(p: number, seed: number, cap = 0.97): { untouched: number; sniped: number; sniperProfit: number } {
  const a = ammFor(p, seed);
  const e = informedExtraction(p, seed, cap);
  const xAfter = a.x + e.spend * (1 - FEE) - e.shares;
  return { untouched: a.x - seed, sniped: xAfter - seed, sniperProfit: e.profit };
}

/** Max profit for a trader who knows YES will win: buy YES (paying the fee) until the price reaches `cap`. */
export function informedExtraction(p: number, seed: number, cap = 0.97): { spend: number; shares: number; profit: number } {
  const a = ammFor(p, seed);
  let lo = 0, hi = seed * 50;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (estimateSwapOutput(a.x, a.y, a.l, mid, "yes").priceAfter < cap) lo = mid;
    else hi = mid;
  }
  const net = lo;
  const shares = estimateSwapOutput(a.x, a.y, a.l, net, "yes").output;
  const spend = net / (1 - FEE);
  return { spend, shares, profit: Math.max(0, shares - spend) };
}

export interface MatchGoals {
  id: string;
  label: string;
  lambda: number; // expected goals (from the O/U 2.5 price)
  goals: number[]; // goal minutes (added time folded into 45 / 90)
}

/** Windows the loop runs: 10 minutes each, per half, from 1' and 46' (the last one ends at 45/90). */
export function windows(): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (const [a, b] of [[1, 45], [46, 90]] as const) for (let s = a; s < b; s += 10) out.push({ start: s, end: Math.min(s + 10, b) });
  return out;
}

export interface SuspensionRow {
  match: string;
  windowsWithGoal: number;
  goals: number;
  poolOff: number; // pool result in its goal windows, suspension off (sniped by anyone who saw the goal)
  poolOn: number; // suspension on, nobody faster than our feed: the pool keeps its windfall
  poolOnFaster: number; // suspension on, one trader ahead of our feed snipes in the gap
  poolNoGoal: number; // the windows without a goal (same either way): the pool's NO side pays out
}

export function suspensionPnl(ms: MatchGoals[], seed = 100): { rows: SuspensionRow[]; total: SuspensionRow } {
  const rows: SuspensionRow[] = [];
  for (const m of ms) {
    let off = 0, on = 0, wins = 0, none = 0;
    for (const w of windows()) {
      const scored = m.goals.some((g) => g >= w.start && (w.end === 45 || w.end === 90 ? g <= w.end : g < w.end));
      if (!scored) {
        const a = ammFor(windowProb(m.lambda, w.start, w.end - w.start), seed);
        none += a.y - seed; // NO wins: the pool's NO tokens pay out
        continue;
      }
      wins++;
      const g = goalWindow(windowProb(m.lambda, w.start, w.end - w.start), seed);
      off += g.sniped;
      on += g.untouched;
    }
    // a trader ahead of our feed takes the same per window either way; with suspension on, nobody
    // else can (the window is closed by the time our feed, and our app, shows the goal)
    rows.push({ match: m.label, windowsWithGoal: wins, goals: m.goals.length, poolOff: off, poolOn: on, poolOnFaster: off, poolNoGoal: none });
  }
  const sum = (k: keyof SuspensionRow) => rows.reduce((s, r) => s + (r[k] as number), 0);
  return { rows, total: { match: "Total", windowsWithGoal: sum("windowsWithGoal"), goals: sum("goals"), poolOff: sum("poolOff"), poolOn: sum("poolOn"), poolOnFaster: sum("poolOnFaster"), poolNoGoal: sum("poolNoGoal") } };
}
