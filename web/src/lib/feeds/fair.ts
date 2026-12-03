/**
 * Fair prices. Pre-match 1X2 + O/U 2.5 come from Polymarket (Gamma) mid prices, de-vigged.
 * In-play goal windows use a Poisson model on the match's expected goals (from the O/U line).
 * Fallbacks keep markets priceable if Polymarket has no event for a fixture.
 */
import type { Fixture } from "./types";

export interface FairPrices {
  home: number;
  draw: number;
  away: number;
  over25: number;
  source: "polymarket" | "model";
}

const DEFAULT: FairPrices = { home: 0.44, draw: 0.27, away: 0.29, over25: 0.55, source: "model" };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\b(afc|fc|cf|sc|ac|club|de|the)\b/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function sameTeam(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const fx = x.split(" ")[0], fy = y.split(" ")[0];
  return fx.length >= 4 && fx === fy && !["manchester", "real", "inter", "atletico", "sporting"].includes(fx);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cache: { at: number; events: any[] } | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function gamma(path: string): Promise<any> {
  const res = await fetch(`https://gamma-api.polymarket.com${path}`, {
    headers: { accept: "application/json", "accept-encoding": "gzip" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`gamma ${res.status}`);
  return res.json();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function gameEvents(): Promise<any[]> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.events;
  const out = [];
  for (const tag of ["epl", "ucl"]) {
    try {
      const evs = await gamma(`/events?tag_slug=${tag}&closed=false&limit=500`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      out.push(...evs.filter((e: any) => /^[a-z]+-[a-z0-9]+-[a-z0-9]+-\d{4}-\d{2}-\d{2}$/.test(e.slug)));
    } catch {
      /* ignore */
    }
  }
  cache = { at: Date.now(), events: out };
  return out;
}

const mid = (m: { bestBid?: number; bestAsk?: number; lastTradePrice?: number }) =>
  m.bestBid != null && m.bestAsk != null ? (m.bestBid + m.bestAsk) / 2 : m.lastTradePrice ?? NaN;

/** De-vigged pre-match prices for a fixture (falls back to a neutral model). */
export async function fairPrices(f: Pick<Fixture, "home" | "away" | "kickoff">): Promise<FairPrices> {
  try {
    const events = await gameEvents();
    const ko = new Date(f.kickoff).getTime();
    const ev = events.find((e) => {
      const t = new Date(e.startTime ?? e.endDate).getTime();
      if (Math.abs(t - ko) > 3 * 3600_000) return false;
      const [h, a] = String(e.title).split(/\s+vs\.?\s+/i);
      return a && sameTeam(h, f.home.name) && sameTeam(a, f.away.name);
    });
    if (!ev) return DEFAULT;
    let home = NaN, draw = NaN, away = NaN;
    for (const m of ev.markets ?? []) {
      if (m.sportsMarketType !== "moneyline") continue;
      const q = String(m.question);
      if (/draw/i.test(q)) draw = mid(m);
      else if (sameTeam(q.replace(/^will\s+/i, "").replace(/\s+win.*$/i, ""), f.home.name)) home = mid(m);
      else away = mid(m);
    }
    if (![home, draw, away].every((x) => x > 0 && x < 1)) return DEFAULT;
    const s = home + draw + away;
    let over25 = DEFAULT.over25;
    try {
      const more = await gamma(`/events?slug=${ev.slug}-more-markets`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ou = more?.[0]?.markets?.find((m: any) => m.sportsMarketType === "totals" && Number(m.line) === 2.5);
      if (ou) {
        const p = mid(ou);
        if (p > 0.05 && p < 0.95) over25 = p;
      }
    } catch {
      /* keep default */
    }
    return { home: home / s, draw: draw / s, away: away / s, over25, source: "polymarket" };
  } catch {
    return DEFAULT;
  }
}

/** Expected total goals λ such that P(Poisson(λ) ≥ 3) = pOver25 (bisection). */
export function lambdaFromOver25(pOver: number): number {
  const over = (l: number) => 1 - Math.exp(-l) * (1 + l + (l * l) / 2);
  let lo = 0.2, hi = 7;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (over(m) < pOver) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** P(at least one goal in a window of `mins` match minutes) given match λ. Late game runs ~20% hotter. */
export function windowProb(lambda: number, startMin: number, mins: number): number {
  const rate = (lambda / 90) * (startMin >= 60 ? 1.2 : startMin < 15 ? 0.85 : 1);
  const p = 1 - Math.exp(-rate * mins);
  return Math.min(0.9, Math.max(0.05, p));
}
