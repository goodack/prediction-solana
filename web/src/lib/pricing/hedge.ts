/**
 * Paper hedger (pure). For every open ticket, each undecided leg carries the pool's exposure
 * "if this leg wins": payout × the chance that all the ticket's other undecided legs win too.
 * Summed per outcome, anything above the threshold is what the house would lay off on
 * Polymarket (buy that outcome's shares, which pay 1 each if it happens).
 */
export interface HedgeLeg {
  market: string;
  side: 1 | 2;
  prob: number; // live chance this leg wins
  decided?: "won" | "lost";
}
export interface HedgeTicket {
  payout: number; // mUSDC
  legs: HedgeLeg[];
}
export interface Exposure {
  market: string;
  side: 1 | 2;
  exposure: number; // mUSDC the pool pays if this outcome happens (expected over the other legs)
  tickets: number;
}

export const HEDGE_THRESHOLD = Number(process.env.HEDGE_THRESHOLD ?? 50); // mUSDC per outcome kept unhedged
export const HEDGE_RATIO = 1; // lay off everything above the threshold (paper)

export function legExposures(tickets: HedgeTicket[]): Exposure[] {
  const out = new Map<string, Exposure>();
  for (const t of tickets) {
    if (t.legs.some((l) => l.decided === "lost")) continue; // ticket already lost: no exposure
    const open = t.legs.filter((l) => !l.decided);
    for (const l of open) {
      const others = open.filter((o) => o !== l).reduce((p, o) => p * Math.min(Math.max(o.prob, 0), 1), 1);
      const k = `${l.market}:${l.side}`;
      const e = out.get(k) ?? { market: l.market, side: l.side, exposure: 0, tickets: 0 };
      e.exposure += t.payout * others;
      e.tickets += 1;
      out.set(k, e);
    }
  }
  return [...out.values()].sort((a, b) => b.exposure - a.exposure);
}

/** Shares to lay off for an outcome (each Polymarket share pays 1 if it happens). */
export function layOffShares(exposure: number, threshold = HEDGE_THRESHOLD, ratio = HEDGE_RATIO): number {
  return Math.max(0, (exposure - threshold) * ratio);
}
