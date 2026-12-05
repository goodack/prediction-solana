import "server-only";
/**
 * What each open bet is worth right now, and how it would be cashed out:
 *   amm   the market is still trading: sell the shares back to the pm-AMM (before kick-off, or an
 *         open goal window in play)
 *   house the market has stopped trading (the match is in play): the pool buys the shares or the
 *         acca back at a quoter-signed value (program `cash_out_single` / `cash_out_acca`)
 */
import type { MarketState } from "../chain/pmamm";
import type { Fixture } from "../feeds/types";
import { estimateSell } from "../client/odds";
import { fairPrices } from "../feeds/fair";
import { accaCashOut, inPlayProbs, kindProb, singleCashOut, type CashOutLeg, type PreMatch } from "../pricing/cashout";
import type { CashOutView } from "../state-types";
import { marketStatus, marketView } from "./state";
import { isVoid, openingChance } from "../live/void";

const U = 1e6;
const IN_PLAY = new Set(["1H", "HT", "2H"]);
/** The house buys back at most this much (mUSDC) per in-play cash out: the score feed lags TV. */
export const MAX_INPLAY_HOUSE_CASHOUT = Number(process.env.MAX_INPLAY_HOUSE_CASHOUT ?? 50);

/** Live Polymarket prices per in-play fixture (null: none), cached 45 s. */
export type LiveFair = Map<string, PreMatch | null>;
const liveCache = new Map<string, { at: number; v: PreMatch | null }>();
export async function liveFairFor(fixtures: (Fixture | undefined)[]): Promise<LiveFair> {
  const out: LiveFair = new Map();
  await Promise.all(
    fixtures.map(async (f) => {
      if (!f || out.has(f.id) || f.sport !== "soccer" || f.replay || !IN_PLAY.has(f.phase)) return;
      const hit = liveCache.get(f.id);
      if (hit && Date.now() - hit.at < 45_000) return void out.set(f.id, hit.v);
      const fr = await fairPrices(f).catch(() => null);
      const v = fr && fr.source === "polymarket" ? { home: fr.home, draw: fr.draw, away: fr.away, over25: fr.over25 } : null;
      liveCache.set(f.id, { at: Date.now(), v });
      out.set(f.id, v);
    }),
  );
  return out;
}

/** The fair prices the match's pre-match markets opened at (normalised), or null. */
export function preMatchOf(fixtureId: string, markets: MarketState[]): PreMatch | null {
  const seed = (k: string) => markets.find((m) => m.parsed?.eventId === fixtureId && m.parsed.kind === k)?.initialPriceBps;
  const [h, d, a, o] = ["1X2:H", "1X2:D", "1X2:A", "OU25"].map(seed);
  if (h == null || d == null || a == null) return null;
  const s = h + d + a;
  return { home: h / s, draw: d / s, away: a / s, over25: o != null ? o / 1e4 : 0.5 };
}

/**
 * Live chance that `side` of a stopped (in-play) market wins, or why we can't price it: the
 * shorter of our model (opening fair prices + score + minutes left) and Polymarket's live price
 * when it has one, so neither a stale opening price nor news the model can't see (red cards,
 * injuries) can be sold to the house above its value.
 */
function inPlayChance(m: MarketState, side: 1 | 2, f: Fixture | undefined, markets: MarketState[], live?: LiveFair): { prob: number } | { reason: string } {
  if (!f) return { reason: "Match data unavailable" };
  if (f.phase === "FT") return { reason: "Settling" };
  if (f.sport !== "soccer") return { reason: "Cash out closes at the start for this sport" };
  if (!IN_PLAY.has(f.phase)) return { reason: "Cash out is paused" };
  const kind = m.parsed?.kind ?? "";
  const pre = preMatchOf(f.id, markets);
  const yes = pre ? kindProb(kind, inPlayProbs(pre, f)) : null;
  if (yes == null) return { reason: "Cash out isn't available on this market in play" };
  const lv = live?.get(f.id);
  const liveYes = lv ? kindProb(kind, lv) : null;
  const pick = (p: number) => (side === 1 ? p : 1 - p);
  return { prob: liveYes == null ? pick(yes) : Math.min(pick(yes), pick(liveYes)) };
}

/** One acca leg's state for cash out. */
export function accaLeg(m: MarketState | undefined, side: 1 | 2, f: Fixture | undefined, markets: MarketState[], now: number, live?: LiveFair): CashOutLeg {
  if (!m) return { state: "unpriced", reason: "Leg not found" };
  if (m.parsed?.eventId.startsWith("R") && !m.resolved) return { state: "unpriced", reason: "No cash out on replays" };
  if (m.resolved) return m.winningSide === side ? { state: "won" } : { state: "lost" };
  if (marketStatus(m, now) === "open" && m.price != null) {
    // Before kick-off: the shorter of the live AMM price and the fair price it opened at, so
    // nobody can push the AMM to inflate a cash-out.
    const spot = side === 1 ? m.price : 1 - m.price;
    const seed = side === 1 ? m.initialPriceBps / 1e4 : 1 - m.initialPriceBps / 1e4;
    return { state: "open", prob: Math.min(spot, seed), inPlay: false };
  }
  const c = inPlayChance(m, side, f, markets, live);
  return "reason" in c ? { state: "unpriced", reason: c.reason } : { state: "open", prob: c.prob, inPlay: true };
}

export function accaCashOutView(payoutBase: number, legs: CashOutLeg[]): CashOutView {
  const r = accaCashOut(payoutBase, legs);
  if (!r.ok) return { available: false, reason: r.reason };
  const inPlay = legs.some((l) => l.state === "open" && l.inPlay);
  if (inPlay && r.value / U > MAX_INPLAY_HOUSE_CASHOUT) return { available: false, reason: `In play, cash out is limited to ${MAX_INPLAY_HOUSE_CASHOUT}` };
  return { available: true, value: r.value / U, via: "house", inPlay };
}

/** A single's cash-out: AMM sale while the market trades, house buy-back in play. */
export function singleCashOutView(m: MarketState, side: "yes" | "no", shares: number, f: Fixture | undefined, markets: MarketState[], now: number, live?: LiveFair): CashOutView {
  if (m.resolved) return { available: false, reason: "Settled" };
  // Replays re-run matches whose results are public: no house buy-backs or AMM exits on them.
  if (m.parsed?.eventId.startsWith("R")) return { available: false, reason: "No cash out on replays" };
  // Postponed and not played within 48 h: void, so the stake comes back (at the opening price).
  if (isVoid(m, f, now)) {
    const value = Math.floor(shares * openingChance(m, side === "yes" ? 1 : 2) * 100) / 100;
    if (value >= 0.01) return { available: true, value, via: "house", inPlay: false, refund: true };
  }
  const st = marketStatus(m, now, f?.score);
  const inWindow = (m.parsed?.kind ?? "").startsWith("GW:");
  if (st === "open" && m.price != null) {
    const value = Math.floor(estimateSell(marketView(m, now), side, shares) * 100) / 100;
    if (value < 0.01) return { available: false, reason: "Worth less than 0.01 now" };
    return { available: true, value, via: "amm", inPlay: inWindow };
  }
  if (st === "suspended") return { available: false, reason: "Suspended" };
  if (inWindow) return { available: false, reason: "Settling" };
  const c = inPlayChance(m, side === "yes" ? 1 : 2, f, markets, live);
  if ("reason" in c) return { available: false, reason: c.reason };
  const r = singleCashOut(Math.round(shares * U), c.prob);
  if (!r.ok) return { available: false, reason: r.reason };
  if (r.value / U > MAX_INPLAY_HOUSE_CASHOUT) return { available: false, reason: `In play, cash out is limited to ${MAX_INPLAY_HOUSE_CASHOUT}` };
  return { available: true, value: r.value / U, via: "house", inPlay: true };
}
