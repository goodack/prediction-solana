/**
 * Liquidity router (pure): one price per selection. Compare what the stake returns on our pm-AMM
 * market with what it returns on Polymarket's order book (plus our margin), offer the better one,
 * and tag where it came from: "Accana" (only ours), "Polymarket depth" (only Polymarket), or
 * "Best of both" (both priced it; the tag's `best` says which won).
 */
export const POLY_MARGIN = 0.02; // the house's margin on Polymarket-priced singles (as the AMM fee)
export const POLY_MAX_DEVIATION = 0.15; // refuse a Polymarket price this far from our fair price

export type RouteTag = "Accana" | "Polymarket depth" | "Best of both";
export interface Route {
  tag: RouteTag;
  best: "accana" | "polymarket";
  odds: number; // decimal odds offered for this stake
  accanaOdds: number | null;
  polyOdds: number | null;
}

/** Offered decimal odds from a Polymarket book fill (shares bought for the stake). */
export function polyOffered(shares: number, stake: number, margin = POLY_MARGIN): number {
  return Math.floor((shares / stake) * (1 - margin) * 100) / 100;
}

/** A Polymarket price we'd trust: inside the deviation band around our own fair price. */
export function polySane(avgPrice: number, fairProb: number, max = POLY_MAX_DEVIATION): boolean {
  return avgPrice > 0.01 && avgPrice < 0.99 && Math.abs(avgPrice - fairProb) <= max;
}

export function pickRoute(accanaOdds: number | null, polyOdds: number | null): Route | null {
  const a = accanaOdds != null && accanaOdds > 1 ? accanaOdds : null;
  const p = polyOdds != null && polyOdds > 1 ? polyOdds : null;
  if (a == null && p == null) return null;
  if (p == null) return { tag: "Accana", best: "accana", odds: a!, accanaOdds: a, polyOdds: null };
  if (a == null) return { tag: "Polymarket depth", best: "polymarket", odds: p, accanaOdds: null, polyOdds: p };
  const best = p > a ? "polymarket" : "accana"; // ties stay on our own market
  return { tag: "Best of both", best, odds: Math.max(a, p), accanaOdds: a, polyOdds: p };
}
