/**
 * Polymarket depth: map our markets to Polymarket CLOB tokens and price a stake by walking the
 * live order book (the same book Jupiter Predict fills against). Test money only: we read the
 * book, we don't trade on it (the hedger records the lay-off it would place).
 */
import type { Fixture } from "./types";
import { polyEvent, polyMoreMarkets, sameTeam } from "./fair";

export interface Level {
  price: number; // USDC per share (0–1)
  size: number; // shares
}
export interface Tokens {
  yes: string;
  no: string;
}

/** Buy `stake` USDC of shares from the asks, cheapest first. */
export function walkAsks(asks: Level[], stake: number): { shares: number; spent: number; avg: number; filled: boolean } {
  let left = stake;
  let shares = 0;
  for (const l of [...asks].sort((a, b) => a.price - b.price)) {
    if (left <= 1e-9) break;
    if (!(l.price > 0 && l.price < 1 && l.size > 0)) continue;
    const cost = Math.min(left, l.price * l.size);
    shares += cost / l.price;
    left -= cost;
  }
  const spent = stake - left;
  return { shares, spent, avg: shares > 0 ? spent / shares : NaN, filled: left <= 1e-6 };
}

/** Cost to buy `shares` from the asks, cheapest first. */
export function costForShares(asks: Level[], shares: number): { cost: number; got: number; avg: number; filled: boolean } {
  let left = shares;
  let cost = 0;
  for (const l of [...asks].sort((a, b) => a.price - b.price)) {
    if (left <= 1e-9) break;
    if (!(l.price > 0 && l.price < 1 && l.size > 0)) continue;
    const take = Math.min(left, l.size);
    cost += take * l.price;
    left -= take;
  }
  const got = shares - left;
  return { cost, got, avg: got > 0 ? cost / got : NaN, filled: left <= 1e-6 };
}

/** USDC available on the asks within `band` of the best price (shown as depth). */
export function depthUsd(asks: Level[], band = 0.05): number {
  const best = Math.min(...asks.map((a) => a.price));
  return asks.filter((a) => a.price <= best + band).reduce((s, a) => s + a.price * a.size, 0);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tokensOf = (m: any): string[] => {
  try {
    return JSON.parse(m.clobTokenIds ?? "[]");
  } catch {
    return [];
  }
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const outcomesOf = (m: any): string[] => {
  try {
    return JSON.parse(m.outcomes ?? "[]");
  } catch {
    return [];
  }
};

/** Polymarket YES/NO tokens for one of our markets (null when Polymarket doesn't list it). */
export async function polyTokens(f: Pick<Fixture, "home" | "away" | "kickoff" | "league" | "sport">, kind: string, label: string): Promise<Tokens | null> {
  const ev = await polyEvent(f);
  if (!ev) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markets: any[] = (ev.markets ?? []).filter((m: any) => !m.closed);
  if (f.sport === "soccer" || !f.sport) {
    if (kind.startsWith("1X2:")) {
      const ml = markets.filter((m) => m.sportsMarketType === "moneyline");
      const want =
        kind === "1X2:D"
          ? ml.find((m) => /draw/i.test(String(m.question)))
          : ml.find((m) => !/draw/i.test(String(m.question)) && sameTeam(String(m.question).replace(/^will\s+/i, "").replace(/\s+win.*$/i, ""), kind === "1X2:H" ? f.home.name : f.away.name));
      const t = want ? tokensOf(want) : [];
      return t.length === 2 ? { yes: t[0], no: t[1] } : null; // outcomes ["Yes","No"]
    }
    if (kind === "OU25") {
      const more = await polyMoreMarkets(ev.slug);
      const ou = more.find((m) => m.sportsMarketType === "totals" && Number(m.line) === 2.5 && !m.closed);
      return overUnder(ou);
    }
    return null;
  }
  if (kind === "ML:H" || kind === "ML:A") {
    const ml = markets.find((m) => m.sportsMarketType === "moneyline");
    const t = ml ? tokensOf(ml) : [];
    const o = ml ? outcomesOf(ml) : [];
    if (t.length !== 2 || o.length !== 2) return null;
    const homeIdx = sameTeam(o[0], f.home.name) ? 0 : sameTeam(o[1], f.home.name) ? 1 : -1;
    if (homeIdx < 0) return null;
    const home = t[homeIdx], away = t[1 - homeIdx];
    return kind === "ML:H" ? { yes: home, no: away } : { yes: away, no: home };
  }
  if (kind === "TOT") {
    const ou = markets.find((m) => m.sportsMarketType === "totals" && Number(m.line) === Number(label));
    return overUnder(ou);
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function overUnder(m: any): Tokens | null {
  if (!m) return null;
  const t = tokensOf(m), o = outcomesOf(m);
  if (t.length !== 2 || o.length !== 2) return null;
  const overIdx = /over/i.test(o[0]) ? 0 : /over/i.test(o[1]) ? 1 : -1;
  return overIdx < 0 ? null : { yes: t[overIdx], no: t[1 - overIdx] };
}

const bookCache = new Map<string, { at: number; asks: Level[] }>();

/** Asks for each token (batched, cached 15 s). */
export async function polyAsks(tokens: string[]): Promise<Map<string, Level[]>> {
  const out = new Map<string, Level[]>();
  const need = tokens.filter((t) => {
    const hit = bookCache.get(t);
    if (hit && Date.now() - hit.at < 15_000) {
      out.set(t, hit.asks);
      return false;
    }
    return true;
  });
  if (need.length) {
    const res = await fetch("https://clob.polymarket.com/books", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(need.map((token_id) => ({ token_id }))),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`clob ${res.status}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const books: any[] = await res.json();
    for (const b of books) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const asks: Level[] = (b.asks ?? []).map((l: any) => ({ price: Number(l.price), size: Number(l.size) }));
      bookCache.set(b.asset_id, { at: Date.now(), asks });
      out.set(b.asset_id, asks);
    }
  }
  return out;
}
