import { estimateSwapOutput } from "@pm-amm/sdk/math";
import type { MarketView } from "../state-types";

export const FEE = 0.02;

/** Price of the chosen side (YES = market price, NO = 1 - price). */
export function sidePrice(m: MarketView, side: "yes" | "no"): number | null {
  if (m.price == null) return null;
  return side === "yes" ? m.price : 1 - m.price;
}

/** Decimal odds shown on the button: fee-adjusted marginal price. */
export function decimalOdds(p: number | null): number | null {
  if (p == null || p <= 0) return null;
  return Math.max(1.01, (1 - FEE) / p);
}

/** The market's chance for a side, as prediction markets show it ("31%"). */
export function fmtChance(p: number | null): string {
  if (p == null) return "–";
  const pct = p * 100;
  return pct > 0 && pct < 1 ? "<1%" : pct > 99 && pct < 100 ? ">99%" : `${Math.round(pct)}%`;
}

export function fmtOdds(o: number | null): string {
  if (o == null) return "–";
  return o >= 100 ? o.toFixed(0) : o >= 10 ? o.toFixed(1) : o.toFixed(2);
}

/** Estimated return for a stake, including price impact on the AMM. */
export function estimateReturn(m: MarketView, side: "yes" | "no", stake: number): number {
  if (!m.amm || stake <= 0) return 0;
  const net = stake * 1e6 * (1 - FEE);
  const r = estimateSwapOutput(m.amm.x, m.amm.y, m.amm.lEff, net, side);
  return r.output / 1e6;
}

export const usd = (n: number, dp = 2) => n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp });
