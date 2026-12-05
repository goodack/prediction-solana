/**
 * Cash-out pricing (pure; shared by the relay, /api/me and the tests).
 *
 * Bookmaker norm: cashing out straight after placing returns ~90% of the stake. A ticket's
 * locked odds already carry the acca margin (1 − m per leg), so we undo that margin on the legs
 * still to play and keep 10%:
 *     value = 90% × payout × Π(live chance of each undecided leg) ÷ (1 − m)^undecided
 * At placement (chances unchanged) that is exactly 90% of the stake; as legs win or prices move it
 * tracks the ticket's value. It is never more than the ticket's fair value (payout × Π chance;
 * 99% before kick-off, 94% in play, where the live price comes from our model and the feed lags),
 * so cashing out can't beat holding on. Legs that have won count as certain; a lost leg means
 * there is nothing to cash out.
 *
 * In play, football match-result and Over/Under 2.5 legs are priced with an independent-Poisson
 * model: the pre-match fair prices fix each side's expected goals, and the goals still to come
 * scale with the minutes left, starting from the live score.
 */
import { lambdaFromOver25 } from "../feeds/fair";
import { LEG_MARGIN } from "./acca";

/** Share of the stake returned on an immediate cash-out (bookmaker norm). */
export const CASHOUT_RETURN = 0.9;
/** Cash-out never pays more than this share of the ticket's fair value. */
export const CASHOUT_MARGIN = 0.01;
export const CASHOUT_MARGIN_INPLAY = 0.06;
export const CASHOUT_TTL_SECS = 20;
/** Smallest cash-out the house pays (base units, 0.01 mUSDC). */
export const MIN_CASHOUT = 10_000;
/** The client's shown value may drop this much before we ask them to look again. */
export const CASHOUT_SLIPPAGE = 0.03;

export interface PreMatch {
  home: number;
  draw: number;
  away: number;
  over25: number;
}

export interface MatchClock {
  phase: "pre" | "1H" | "HT" | "2H" | "live" | "FT" | "postponed";
  minute: number;
  score: { home: number; away: number };
}

const MAXG = 12;

function poisson(l: number): number[] {
  const out: number[] = [];
  let p = Math.exp(-l);
  for (let k = 0; k <= MAXG; k++) {
    out.push(p);
    p = (p * l) / (k + 1);
  }
  return out;
}

/** Final-result probabilities from the current score and the goals still expected. */
function outcome(lh: number, la: number, score: { home: number; away: number }): PreMatch {
  const ph = poisson(lh);
  const pa = poisson(la);
  let home = 0, draw = 0, away = 0, over = 0;
  for (let i = 0; i <= MAXG; i++)
    for (let j = 0; j <= MAXG; j++) {
      const p = ph[i] * pa[j];
      const h = score.home + i;
      const a = score.away + j;
      if (h > a) home += p;
      else if (h === a) draw += p;
      else away += p;
      if (h + a >= 3) over += p;
    }
  const s = home + draw + away;
  return { home: home / s, draw: draw / s, away: away / s, over25: over / s };
}

/** Each side's expected goals over 90 minutes, from the pre-match fair prices. */
export function matchLambdas(pre: PreMatch): { home: number; away: number } {
  const total = lambdaFromOver25(Math.min(0.95, Math.max(0.05, pre.over25)));
  const sum = pre.home + pre.draw + pre.away;
  const target = (pre.home - pre.away) / (sum || 1);
  let lo = 0.02, hi = 0.98;
  for (let i = 0; i < 50; i++) {
    const s = (lo + hi) / 2;
    const o = outcome(s * total, (1 - s) * total, { home: 0, away: 0 });
    if (o.home - o.away < target) lo = s;
    else hi = s;
  }
  const s = (lo + hi) / 2;
  return { home: s * total, away: (1 - s) * total };
}

/** Share of the 90 minutes still to play (a little is always left in added time). */
export function minutesLeftFraction(c: MatchClock): number {
  if (c.phase === "pre") return 1;
  if (c.phase === "FT") return 0;
  if (c.phase === "HT") return 0.5;
  const m = c.phase === "1H" ? Math.min(Math.max(c.minute, 0), 45) : Math.min(Math.max(c.minute, 45), 90);
  const left = c.phase === "1H" ? 90 - m : Math.max(90 - m, 2);
  return left / 90;
}

/** Live probabilities of the final result and Over 2.5, for a football match in play. */
export function inPlayProbs(pre: PreMatch, c: MatchClock): PreMatch {
  const l = matchLambdas(pre);
  const f = minutesLeftFraction(c);
  return outcome(l.home * f, l.away * f, c.score);
}

/** YES probability of a football market kind from match probabilities (null: not modelled). */
export function kindProb(kind: string, p: PreMatch): number | null {
  if (kind === "1X2:H") return p.home;
  if (kind === "1X2:D") return p.draw;
  if (kind === "1X2:A") return p.away;
  if (kind === "OU25") return p.over25;
  return null;
}

export type CashOutLeg =
  | { state: "won" }
  | { state: "lost" }
  | { state: "open"; prob: number; inPlay: boolean }
  | { state: "unpriced"; reason: string };

export type CashOutResult = { ok: true; value: number; fair: number } | { ok: false; reason: string };

/** Value of an acca ticket (base units): payout × Π(chance) × Π(1 − margin) over undecided legs. */
export function accaCashOut(payout: number, legs: CashOutLeg[]): CashOutResult {
  let prob = 1;
  let open = 0;
  let inPlay = false;
  for (const l of legs) {
    if (l.state === "lost") return { ok: false, reason: "A leg has lost" };
    if (l.state === "unpriced") return { ok: false, reason: l.reason };
    if (l.state === "won") continue;
    open++;
    prob *= Math.min(Math.max(l.prob, 0), 1);
    inPlay ||= l.inPlay;
  }
  if (open === 0) return { ok: false, reason: "Every leg has won: it pays out in full" };
  const fair = payout * prob;
  const norm = (CASHOUT_RETURN * fair) / Math.pow(1 - LEG_MARGIN, open);
  const cap = fair * (1 - (inPlay ? CASHOUT_MARGIN_INPLAY : CASHOUT_MARGIN));
  const value = Math.floor(Math.min(norm, cap) / MIN_CASHOUT) * MIN_CASHOUT;
  if (value < MIN_CASHOUT) return { ok: false, reason: "Worth less than 0.01 now" };
  if (value >= payout) return { ok: false, reason: "Settling" };
  return { ok: true, value, fair: Math.floor(fair) };
}

/** Value of single shares bought back by the house in play (base units; each share pays 1). */
export function singleCashOut(shares: number, prob: number): CashOutResult {
  const fair = shares * Math.min(Math.max(prob, 0), 1);
  const value = Math.floor((fair * (1 - CASHOUT_MARGIN_INPLAY)) / MIN_CASHOUT) * MIN_CASHOUT;
  if (value < MIN_CASHOUT) return { ok: false, reason: "Worth less than 0.01 now" };
  if (value >= shares) return { ok: false, reason: "Settling" };
  return { ok: true, value, fair: Math.floor(fair) };
}
