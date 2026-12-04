import { capitalPhi, estimateSwapOutput, phi } from "@pm-amm/sdk/math";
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

export function fmtOdds(o: number | null): string {
  if (o == null) return "–";
  return o >= 100 ? o.toFixed(0) : o >= 10 ? o.toFixed(1) : o.toFixed(2);
}

/** Implied chance of winning, from the decimal odds shown (so it always matches them). */
export function fmtPct(o: number | null): string {
  if (o == null || o <= 0) return "–";
  const pct = 100 / o;
  return pct < 1 ? "<1%" : pct > 99 ? ">99%" : `${Math.round(pct)}%`;
}

/** Estimated return for a stake, including price impact on the AMM. */
export function estimateReturn(m: MarketView, side: "yes" | "no", stake: number): number {
  if (!m.amm || stake <= 0) return 0;
  const net = stake * 1e6 * (1 - FEE);
  const r = estimateSwapOutput(m.amm.x, m.amm.y, m.amm.lEff, net, side);
  return r.output / 1e6;
}

// pm-AMM curve, parametrised by u = (y − x) / L: x = L(uΦ(u) + φ(u) − u), y = L(uΦ(u) + φ(u)).
const curveY = (u: number, l: number) => l * (u * capitalPhi(u) + phi(u));
function yFromX(x: number, l: number): number {
  let lo = -8, hi = 8;
  for (let i = 0; i < 60; i++) {
    const u = (lo + hi) / 2;
    if (curveY(u, l) - l * u > x) lo = u; // x(u) falls as u rises
    else hi = u;
  }
  return curveY((lo + hi) / 2, l);
}

/**
 * mUSDC received for selling `shares` of one side back to the AMM (the market buys them and
 * redeems YES+NO pairs), after the fee. Solves for the cash c that keeps the reserves on the curve.
 */
export function estimateSell(m: MarketView, side: "yes" | "no", shares: number): number {
  if (!m.amm || shares <= 0) return 0;
  const d = shares * 1e6;
  // selling YES: x' = x + d − c, y' = y − c (selling NO is the mirror image)
  const [a, b] = side === "yes" ? [m.amm.x, m.amm.y] : [m.amm.y, m.amm.x];
  const l = m.amm.lEff;
  let lo = 0, hi = d;
  for (let i = 0; i < 60; i++) {
    const c = (lo + hi) / 2;
    // on the curve, the "b" reserve that matches a + d − c (curve is symmetric under swapping x, y)
    if (yFromX(a + d - c, l) < b - c) lo = c;
    else hi = c;
  }
  return (((lo + hi) / 2) * (1 - FEE)) / 1e6;
}

export const usd = (n: number, dp = 2) => n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp });
