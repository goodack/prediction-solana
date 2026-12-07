import "server-only";
/**
 * Suspension log: every in-play suspension, matched to the play that caused it.
 *
 * Everything here is independently checkable: the play's time comes from ESPN's play-by-play
 * (its recorded wall clock; for replays, the replay schedule), the suspension is our operator's
 * on-chain WithdrawLiquidity transaction (its block time), and the bets are users' swaps on the
 * same market. "Bets in the gap" are bets that landed after the play but before the suspension:
 * the exposure a slow feed leaves the house with.
 */
import { PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import type { MarketState } from "../chain/pmamm";
import { fetchSummary } from "../feeds/espn";
import { parseReplayId } from "../feeds/replay";
import { replayRealOffset } from "../feeds/usreplay";
import { parseFixtureId, leagueByCode } from "../leagues";
import { usReplaySource } from "../live/fixtures";
import { isLiveKind, parseLiveLabel } from "../live/inplay";
import { parseWindowLabel } from "../live/plan";
import { server } from "./env";
import { ourMarkets } from "./state";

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

const LOOKBACK_SECS = 4 * 86_400;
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

/** One market's on-chain history: the suspension and the users' bets. */
interface MarketTxs {
  suspend?: { ts: number; sig: string };
  bets: number[]; // block times
}
const txCache = new Map<string, MarketTxs>();

async function marketTxs(m: MarketState): Promise<MarketTxs> {
  const hit = txCache.get(m.address);
  if (hit) return hit;
  const { conn } = server();
  const sigs = await conn.getSignaturesForAddress(new PublicKey(m.address), { limit: 100 });
  const ok = sigs.filter((s) => !s.err);
  const txs: (ParsedTransactionWithMeta | null)[] = [];
  for (let i = 0; i < ok.length; i += 25) txs.push(...(await conn.getParsedTransactions(ok.slice(i, i + 25).map((s) => s.signature), { maxSupportedTransactionVersion: 0 })));
  const out: MarketTxs = { bets: [] };
  txs.forEach((t, i) => {
    const logs = (t?.meta?.logMessages ?? []).join("\n");
    const ts = t?.blockTime ?? ok[i].blockTime ?? 0;
    const house = logs.includes("Instruction: MarketCpi");
    if (house && logs.includes("Instruction: WithdrawLiquidity") && (!out.suspend || ts < out.suspend.ts)) out.suspend = { ts, sig: ok[i].signature };
    if (!house && logs.includes("Instruction: Swap")) out.bets.push(ts);
  });
  // a settled market's history is final: cache it for the life of the instance
  if (m.resolved) txCache.set(m.address, out);
  return out;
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

let viewCache: { at: number; view: Promise<ProofView> } | null = null;

/** The log, recomputed at most every 2 minutes (settled markets are cached for good). */
export function proofView(): Promise<ProofView> {
  if (viewCache && Date.now() - viewCache.at < 120_000) return viewCache.view;
  const view = buildProofView();
  viewCache = { at: Date.now(), view };
  view.catch(() => (viewCache = null));
  return view;
}

async function buildProofView(): Promise<ProofView> {
  const now = Math.floor(Date.now() / 1000);
  const markets = (await ourMarkets(10_000)).filter((m) => {
    const k = m.parsed?.kind ?? "";
    return (k.startsWith("GW:") || isLiveKind(k)) && (m.suspended || m.resolved) && now - m.startTs < LOOKBACK_SECS;
  });
  let betsChecked = 0;
  let otherClosures = 0;
  const rows = (
    await pool(markets, 6, async (m): Promise<SuspensionRow | null> => {
      const k = m.parsed!.kind;
      const label = isLiveKind(k) ? parseLiveLabel(m.parsed!.label) : parseWindowLabel(m.parsed!.label);
      const [txs, fx] = await Promise.all([marketTxs(m), fixtureEvents(m.parsed!.eventId)]);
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
    marketsChecked: markets.length,
    betsChecked,
    otherClosures,
  };
}
