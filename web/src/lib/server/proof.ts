import "server-only";
import { after } from "next/server";
/**
 * Suspension log: every in-play suspension, matched to the play that caused it.
 *
 * Everything here is independently checkable: the play's time comes from ESPN's play-by-play
 * (its recorded wall clock; for replays, the replay schedule), the suspension is our operator's
 * on-chain WithdrawLiquidity transaction (its block time), and the bets are users' swaps on the
 * same market. "Bets in the gap" are bets that landed after the play but before the suspension:
 * the exposure a slow feed leaves the house with.
 */
import type { MarketState } from "../chain/pmamm";
import { fetchMarketTxs, historyConnection, historyFinal, inProofScope, isRateLimited, OutOfTime, Pacer, HISTORY_CALLS_PER_SEC, type MarketTxs } from "../chain/history";
import { fetchSummary } from "../feeds/espn";
import { parseReplayId } from "../feeds/replay";
import { replayRealOffset } from "../feeds/usreplay";
import { parseFixtureId, leagueByCode } from "../leagues";
import { usReplaySource } from "../live/fixtures";
import { isLiveKind, parseLiveLabel } from "../live/inplay";
import { parseWindowLabel } from "../live/plan";
import { ourMarkets } from "./state";
import snapshot from "./proof-snapshot.json";

export interface SuspensionRow {
  market: string;
  fixtureId: string;
  match: string; // "Bills @ Patriots"
  league: string;
  replay: boolean;
  kind: "score" | "period-end" | "full-time";
  trigger: string; // what happened
  scoreBefore: string;
  scoreAfter: string;
  eventTs: number; // when it happened
  suspendTs: number; // block time of the suspension
  suspendSig: string;
  gapSecs: number;
  betsInGap: number;
}

export interface ProofView {
  generatedAt: number;
  rows: SuspensionRow[];
  live: GapStats;
  replay: GapStats;
  marketsChecked: number;
  betsChecked: number;
  otherClosures: number; // windows that simply ended, near-certain results (no triggering play)
  pending: number; // in-scope markets whose history hasn't been fetched yet (rate limits); next build continues
}

export interface GapStats {
  count: number;
  median: number | null;
  p90: number | null;
  max: number | null;
  betsInGap: number;
}

interface PlayEvent {
  ts: number;
  home: number;
  away: number;
  scoring: boolean;
  periodEnd: boolean;
  final: boolean;
  text: string;
}

const END_RE = /end (of )?(period|quarter|half|game|regulation)|halftime|end regular time/i;
const FINAL_RE = /\bend (of )?game\b|\bend regular time\b|\bfull time\b/i;
const END_PERIOD_RE = END_RE;
/** "(Shotgun) C.Stroud pass short right to N.Collins for 12 yards, TOUCHDOWN" → "C.Stroud pass short right to N.Collins for 12 yards" */
const playText = (t: string) => t.replace(/^(\([^)]*\)\s*)+/, "").split(/[(,]/)[0].trim();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function usEvents(summary: any): PlayEvent[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let plays: any[] = summary?.plays ?? [];
  if (!plays.length && summary?.drives) plays = (summary.drives.previous ?? []).flatMap((d: any) => d.plays ?? []); // eslint-disable-line @typescript-eslint/no-explicit-any
  return plays
    .filter((p) => p.wallclock)
    .map((p) => {
      const type = String(p.type?.text ?? "");
      return {
        ts: Math.floor(new Date(p.wallclock).getTime() / 1000),
        home: Number(p.homeScore ?? 0),
        away: Number(p.awayScore ?? 0),
        scoring: !!p.scoringPlay,
        periodEnd: END_PERIOD_RE.test(type) && !/timeout/i.test(type),
        final: FINAL_RE.test(type),
        text: p.scoringPlay ? `${type}${p.text ? `: ${playText(String(p.text))}` : ""}` : type,
      };
    });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function soccerEvents(summary: any): PlayEvent[] {
  const homeId = String(summary?.header?.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === "home")?.id ?? ""); // eslint-disable-line @typescript-eslint/no-explicit-any
  let h = 0, a = 0;
  const out: PlayEvent[] = [];
  for (const k of summary?.keyEvents ?? []) {
    if (!k.wallclock) continue;
    const type = String(k.type?.text ?? "");
    if (k.scoringPlay && !/shootout/i.test(type)) {
      if (String(k.team?.id) === homeId) h++;
      else a++;
    }
    out.push({
      ts: Math.floor(new Date(k.wallclock).getTime() / 1000),
      home: h,
      away: a,
      scoring: !!k.scoringPlay,
      periodEnd: END_RE.test(type),
      final: FINAL_RE.test(type),
      text: k.scoringPlay ? `Goal ${k.clock?.displayValue ?? ""}${k.participants?.[0]?.athlete?.displayName ? `: ${k.participants[0].athlete.displayName}` : ""}` : type,
    });
  }
  return out.sort((x, y) => x.ts - y.ts);
}

const eventCache = new Map<string, { at: number; match: string; league: string; events: PlayEvent[] }>();

async function fixtureEvents(fixtureId: string): Promise<{ match: string; league: string; events: PlayEvent[] } | null> {
  const hit = eventCache.get(fixtureId);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit;
  const r = parseReplayId(fixtureId);
  let out: { match: string; league: string; events: PlayEvent[] } | null = null;
  if (r?.league) {
    const src = await usReplaySource(r.league, r.espnId);
    if (src)
      out = {
        match: `${src.fixture.away.short} @ ${src.fixture.home.short}`,
        league: r.league,
        events: src.points.map((p) => ({
          ts: Math.floor(r.startUnix + replayRealOffset(src, r.speed, p.g)),
          home: p.home,
          away: p.away,
          scoring: !!p.text,
          periodEnd: END_RE.test(p.type ?? "") && !/timeout/i.test(p.type ?? ""),
          final: FINAL_RE.test(p.type ?? ""),
          text: p.text ? `${p.type ?? "Score"}: ${playText(p.text)}` : p.type ?? "",
        })),
      };
  } else if (!r) {
    const { code, espnId } = parseFixtureId(fixtureId);
    const league = code ?? "epl";
    const lg = leagueByCode(league);
    const s = await fetchSummary(espnId, league);
    if (s && lg) {
      const cs = s.header?.competitions?.[0]?.competitors ?? [];
       
      const name = (side: string) => {
        const t = cs.find((c: any) => c.homeAway === side)?.team; // eslint-disable-line @typescript-eslint/no-explicit-any
        return t?.shortDisplayName ?? t?.name ?? t?.displayName ?? side;
      };
      out = { match: lg.sport === "soccer" ? `${name("home")} v ${name("away")}` : `${name("away")} @ ${name("home")}`, league, events: lg.sport === "soccer" ? soccerEvents(s) : usEvents(s) };
    }
  }
  if (out) eventCache.set(fixtureId, { at: Date.now(), ...out });
  return out;
}

/**
 * Market histories: the shipped snapshot (settled markets, see scripts/proof-snapshot.ts), then
 * whatever this instance has fetched since. Both are final, so neither expires.
 */
const SNAPSHOT = (snapshot as { markets: Record<string, MarketTxs> }).markets;
const txCache = new Map<string, MarketTxs>();
const known = (addr: string): MarketTxs | undefined => SNAPSHOT[addr] ?? txCache.get(addr);

/** Paced to public devnet's history allowance. Shared by every build on this instance. */
const pacer = new Pacer(HISTORY_CALLS_PER_SEC);
/**
 * A visitor waits at most this long for histories the snapshot doesn't have; the log then shows
 * what it has (`pending`) and the fetch carries on in the background (`after`) for up to
 * WARM_BUDGET_MS, so the next visit on this instance gets the full log.
 */
const REQUEST_BUDGET_MS = 6_000;
const WARM_BUDGET_MS = 45_000;
let warming = false;
/** The latest build's markets with no history yet (kept out of the public JSON). */
let pendingMarkets: MarketState[] = [];

/** Fetch unknown markets' histories, paced, until `budgetMs` runs out. Returns the ones fetched. */
async function fetchMissing(markets: MarketState[], budgetMs: number): Promise<Map<string, MarketTxs>> {
  const got = new Map<string, MarketTxs>();
  const todo = markets.filter((m) => !known(m.address));
  if (!todo.length) return got;
  const conn = historyConnection();
  const deadline = Date.now() + budgetMs;
  await pool(todo, 2, async (m) => {
    if (Date.now() > deadline) return;
    try {
      const t = await fetchMarketTxs(conn, m.address, pacer, deadline);
      got.set(m.address, t);
      if (historyFinal(m, t)) txCache.set(m.address, t);
    } catch (e) {
      if (e instanceof OutOfTime) return;
      if (isRateLimited(e)) pacer.backoff(3_000);
      else console.error(`proof: ${m.address}: ${(e as Error).message?.slice(0, 160)}`);
    }
  });
  return got;
}

/** After the response: keep fetching what's pending, then drop the cached view so it's rebuilt. */
function warmInBackground(markets: MarketState[]) {
  if (warming) return;
  warming = true;
  after(async () => {
    try {
      await fetchMissing(markets, WARM_BUDGET_MS);
    } finally {
      warming = false;
      viewCache = null;
    }
  });
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

function stats(rows: SuspensionRow[]): GapStats {
  const gaps = rows.map((r) => r.gapSecs).sort((a, b) => a - b);
  const q = (p: number) => (gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(p * (gaps.length - 1) + 0.5))] : null);
  return { count: rows.length, median: q(0.5), p90: q(0.9), max: gaps.length ? gaps[gaps.length - 1] : null, betsInGap: rows.reduce((s, r) => s + r.betsInGap, 0) };
}

let viewCache: { at: number; ttl: number; view: Promise<ProofView> } | null = null;

/**
 * The log, recomputed at most every 2 minutes (every 20 s while histories are still loading).
 * Call it during a request (page or route handler): it may schedule background work with `after`.
 */
export async function proofView(): Promise<ProofView> {
  if (!viewCache || Date.now() - viewCache.at >= viewCache.ttl) {
    const view = buildProofView();
    const entry = { at: Date.now(), ttl: 120_000, view };
    viewCache = entry;
    view.then((v) => (entry.ttl = v.pending ? 20_000 : 120_000)).catch(() => (viewCache = null));
  }
  const v = await viewCache.view;
  if (v.pending) warmInBackground(pendingMarkets);
  return v;
}

async function buildProofView(): Promise<ProofView> {
  const now = Math.floor(Date.now() / 1000);
  const markets = (await ourMarkets(10_000)).filter((m) => inProofScope(m, now));
  // while a background fetch is running it has the pacer: render with what's known
  const fresh = warming ? new Map<string, MarketTxs>() : await fetchMissing(markets, REQUEST_BUDGET_MS);
  const txsOf = (addr: string) => known(addr) ?? fresh.get(addr);
  pendingMarkets = markets.filter((m) => !txsOf(m.address));
  const pending = pendingMarkets.length;
  let betsChecked = 0;
  let otherClosures = 0;
  const rows = (
    await pool(markets, 6, async (m): Promise<SuspensionRow | null> => {
      const k = m.parsed!.kind;
      const label = isLiveKind(k) ? parseLiveLabel(m.parsed!.label) : parseWindowLabel(m.parsed!.label);
      const txs = txsOf(m.address);
      if (!txs) return null; // pending: rate-limited this time
      const fx = await fixtureEvents(m.parsed!.eventId);
      betsChecked += txs.bets.length;
      if (!txs.suspend || !label || !fx) return null;
      const S = txs.suspend.ts;
      // liquidity withdrawn after the market had already expired is clean-up, not a suspension
      if (S > m.endTs + 5) {
        otherClosures++;
        return null;
      }
      const basketball = isLiveKind(k) && /nba|cbb/.test(fx.league);
      // the first play after the market opened that should have suspended it
      const e = fx.events.find(
        (x) =>
          x.ts >= m.startTs - 5 &&
          x.ts <= S + 5 &&
          ((x.scoring && (x.home !== label.home || x.away !== label.away) && !basketball) || (basketball && x.periodEnd) || x.final),
      );
      if (!e) {
        otherClosures++;
        return null;
      }
      const kind: SuspensionRow["kind"] = e.scoring && !basketball ? "score" : e.final ? "full-time" : "period-end";
      return {
        market: m.address,
        fixtureId: m.parsed!.eventId,
        match: fx.match,
        league: fx.league,
        replay: !!parseReplayId(m.parsed!.eventId),
        kind,
        trigger: e.text,
        scoreBefore: `${label.home}–${label.away}`,
        scoreAfter: `${e.home}–${e.away}`,
        eventTs: e.ts,
        suspendTs: S,
        suspendSig: txs.suspend.sig,
        gapSecs: Math.max(0, S - e.ts),
        betsInGap: txs.bets.filter((t) => t >= e.ts && t <= S).length,
      };
    })
  ).filter((r): r is SuspensionRow => !!r);
  rows.sort((a, b) => b.suspendTs - a.suspendTs);
  return {
    generatedAt: now,
    rows,
    live: stats(rows.filter((r) => !r.replay)),
    replay: stats(rows.filter((r) => r.replay)),
    marketsChecked: markets.length - pending,
    betsChecked,
    otherClosures,
    pending,
  };
}
