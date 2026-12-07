/**
 * Fair prices. Pre-match 1X2 + O/U 2.5 come from Polymarket (Gamma) mid prices, de-vigged.
 * In-play goal windows use a Poisson model on the match's expected goals (from the O/U line).
 * Fallbacks keep markets priceable if Polymarket has no event for a fixture.
 */
import type { Fixture } from "./types";
import { leagueByCode } from "../leagues";

export interface FairPrices {
  home: number;
  draw: number; // 0 for sports without draws
  away: number;
  /** P(over): football over 2.5 goals; other sports over `totalLine` points/goals. */
  over25: number;
  totalLine?: number;
  source: "polymarket" | "model";
}

const DEFAULT_SOCCER: FairPrices = { home: 0.44, draw: 0.27, away: 0.29, over25: 0.55, source: "model" };
const defaultFor = (league?: string): FairPrices => {
  const lg = league ? leagueByCode(league) : undefined;
  if (!lg || lg.sport === "soccer") return DEFAULT_SOCCER;
  return { home: 0.55, draw: 0, away: 0.45, over25: 0.5, totalLine: lg.totalLine, source: "model" };
};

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
  if (fx.length >= 4 && fx === fy && !["manchester", "real", "inter", "atletico", "sporting", "new", "los", "san"].includes(fx)) return true;
  // US sports: nickname match ("Lakers" vs "Los Angeles Lakers")
  const lx = x.split(" ").pop()!, ly = y.split(" ").pop()!;
  return lx.length >= 4 && lx === ly;
}

const tagCache = new Map<string, { at: number; events: any[] }>(); // eslint-disable-line @typescript-eslint/no-explicit-any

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

/** Game events (slug "<lg>-<a>-<b>-YYYY-MM-DD") for a Polymarket tag, paged, cached 5 min. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function gameEvents(tag: string): Promise<any[]> {
  const hit = tagCache.get(tag);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.events;
  const out = [];
  for (let offset = 0; offset < 600; offset += 100) {
    try {
      const evs = await gamma(`/events?tag_slug=${tag}&closed=false&limit=100&offset=${offset}`);
      if (!Array.isArray(evs) || evs.length === 0) break;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      out.push(...evs.filter((e: any) => /^[a-z0-9]+-[a-z0-9]+-[a-z0-9]+-\d{4}-\d{2}-\d{2}$/.test(e.slug)));
      if (evs.length < 100) break;
    } catch {
      break;
    }
  }
  tagCache.set(tag, { at: Date.now(), events: out });
  return out;
}

const mid = (m: { bestBid?: number; bestAsk?: number; lastTradePrice?: number }) =>
  m.bestBid != null && m.bestAsk != null ? (m.bestBid + m.bestAsk) / 2 : m.lastTradePrice ?? NaN;

/** De-vigged pre-match prices for a fixture (falls back to a neutral model). */
export async function fairPrices(f: Pick<Fixture, "home" | "away" | "kickoff"> & { league?: string }): Promise<FairPrices> {
  const lg = leagueByCode(f.league ?? "epl");
  const fallback = defaultFor(f.league);
  try {
    const ko = new Date(f.kickoff).getTime();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let ev: any = null;
    for (const tag of lg?.polyTags ?? ["epl", "ucl"]) {
      const events = await gameEvents(tag);
      ev = events.find((e) => {
        const t = new Date(e.startTime ?? e.endDate).getTime();
        if (Math.abs(t - ko) > 6 * 3600_000) return false;
        const [h, a] = String(e.title).split(/\s+(?:vs\.?|@)\s+/i);
        return !!a && ((sameTeam(h, f.home.name) && sameTeam(a, f.away.name)) || (sameTeam(h, f.away.name) && sameTeam(a, f.home.name)));
      });
      if (ev) break;
    }
    if (!ev) return fallback;
    if (!lg || lg.sport === "soccer") {
      let home = NaN, draw = NaN, away = NaN;
      for (const m of ev.markets ?? []) {
        if (m.sportsMarketType !== "moneyline") continue;
        const q = String(m.question);
        if (/draw/i.test(q)) draw = mid(m);
        else if (sameTeam(q.replace(/^will\s+/i, "").replace(/\s+win.*$/i, ""), f.home.name)) home = mid(m);
        else away = mid(m);
      }
      if (![home, draw, away].every((x) => x > 0 && x < 1)) return fallback;
      const sum = home + draw + away;
      let over25 = DEFAULT_SOCCER.over25;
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
      return { home: home / sum, draw: draw / sum, away: away / sum, over25, source: "polymarket" };
    }
    // two-way sports: one moneyline market with the two team names as outcomes
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ml = (ev.markets ?? []).find((m: any) => m.sportsMarketType === "moneyline" && !m.closed);
    if (!ml) return fallback;
    const outcomes: string[] = JSON.parse(ml.outcomes);
    const p0 = mid(ml);
    if (!(p0 > 0.02 && p0 < 0.98)) return fallback;
    const homeFirst = sameTeam(outcomes[0], f.home.name) || !sameTeam(outcomes[0], f.away.name);
    const home = homeFirst ? p0 : 1 - p0;
    // main total: the line priced closest to 50/50
    let totalLine = lg.totalLine, over = 0.5, best = 1;
    for (const m of ev.markets ?? []) {
      if (m.sportsMarketType !== "totals" || m.closed) continue;
      const p = mid(m);
      if (!(p > 0.05 && p < 0.95)) continue;
      if (Math.abs(p - 0.5) < best) {
        best = Math.abs(p - 0.5);
        totalLine = Number(m.line);
        over = p;
      }
    }
    return { home, draw: 0, away: 1 - home, over25: over, totalLine, source: "polymarket" };
  } catch {
    return fallback;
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

// ---------------------------------------------------------------------------------------------
// In-play (US sports): live home win probability.

const slugCache = new Map<string, { at: number; slug: string | null }>();
const liveCache = new Map<string, { at: number; home: number | null }>();

/** The Polymarket game event for a fixture (slug cached 30 min; null when there isn't one). */
async function eventSlug(f: Pick<Fixture, "id" | "home" | "away" | "kickoff"> & { league?: string }): Promise<string | null> {
  const hit = slugCache.get(f.id);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.slug;
  const lg = leagueByCode(f.league ?? "");
  const ko = new Date(f.kickoff).getTime();
  let slug: string | null = null;
  for (const tag of lg?.polyTags ?? []) {
    const ev = (await gameEvents(tag)).find((e) => {
      const t = new Date(e.startTime ?? e.endDate).getTime();
      if (Math.abs(t - ko) > 6 * 3600_000) return false;
      const [h, a] = String(e.title).split(/\s+(?:vs\.?|@)\s+/i);
      return !!a && ((sameTeam(h, f.home.name) && sameTeam(a, f.away.name)) || (sameTeam(h, f.away.name) && sameTeam(a, f.home.name)));
    });
    if (ev) {
      slug = ev.slug;
      break;
    }
  }
  slugCache.set(f.id, { at: Date.now(), slug });
  return slug;
}

/** Polymarket's in-play moneyline mid for the home side (null if no tight two-sided book). */
export async function polymarketLiveHome(f: Pick<Fixture, "id" | "home" | "away" | "kickoff"> & { league?: string }, maxAgeMs = 3_000): Promise<number | null> {
  const hit = liveCache.get(f.id);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.home;
  let home: number | null = null;
  try {
    const slug = await eventSlug(f);
    if (slug) {
      const evs = await gamma(`/events?slug=${slug}`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ml = (evs?.[0]?.markets ?? []).find((m: any) => m.sportsMarketType === "moneyline" && !m.closed);
      if (ml && ml.bestBid != null && ml.bestAsk != null && ml.bestAsk - ml.bestBid <= 0.06) {
        const p0 = (Number(ml.bestBid) + Number(ml.bestAsk)) / 2;
        const outcomes: string[] = JSON.parse(ml.outcomes);
        const homeFirst = sameTeam(outcomes[0], f.home.name) || !sameTeam(outcomes[0], f.away.name);
        if (p0 > 0.005 && p0 < 0.995) home = homeFirst ? p0 : 1 - p0;
      }
    }
  } catch {
    home = null;
  }
  liveCache.set(f.id, { at: Date.now(), home });
  return home;
}
