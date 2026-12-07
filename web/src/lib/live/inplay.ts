/**
 * In-play "To win" for US sports (NFL, NBA, NHL, college). Client-safe and pure.
 *
 * A live game trades in segments: market kind LW:<openUnixMinute>, YES = home wins, label
 * "<h>-<a>@<period>" (the score and period it opened at). The house opens a segment at the live
 * fair price and keeps it there with repricing swaps. It suspends the segment on-chain (100%
 * liquidity withdrawn) when:
 *   - anyone scores (NFL, college football, NHL: scores are rare and move the price a lot),
 *   - a period ends (basketball: scores every ~20 s, so price drift is handled by repricing),
 *   - the result is close to certain (outside 4–96%), or the game ends.
 * After a 30 s cool-down a fresh segment opens at the new fair price. Every segment of a game
 * settles on the final result. A tie (NFL only, very rare) settles NO: the away side.
 */
import type { MarketState } from "../chain/pmamm";
import type { Fixture } from "../feeds/types";
import type { MarketKind } from "../chain/names";
import type { Sport } from "../leagues";

export interface GameShape {
  periods: number; // regulation periods
  periodSecs: number; // game-clock seconds per period
  sigma: number; // s.d. of the full-game final margin (points / goals)
  wallMins: number; // typical real-time length of a whole game
  suspendOnScore: boolean;
}

const SHAPES: Record<Exclude<Sport, "soccer">, GameShape> = {
  football: { periods: 4, periodSecs: 900, sigma: 13.5, wallMins: 190, suspendOnScore: true },
  basketball: { periods: 4, periodSecs: 720, sigma: 12, wallMins: 140, suspendOnScore: false },
  hockey: { periods: 3, periodSecs: 1200, sigma: 2.1, wallMins: 155, suspendOnScore: true },
};
const LEAGUE_SHAPES: Record<string, Partial<GameShape>> = {
  cfb: { sigma: 16, wallMins: 210 },
  cbb: { periods: 2, periodSecs: 1200, sigma: 11, wallMins: 125 },
};

export function gameShape(f: Pick<Fixture, "sport" | "league">): GameShape | null {
  if (!f.sport || f.sport === "soccer") return null;
  return { ...SHAPES[f.sport], ...LEAGUE_SHAPES[f.league] };
}

export const LIVE = {
  seed: BigInt(process.env.LIVE_SEED ?? 100) * 1_000_000n,
  cooldownSecs: Number(process.env.LIVE_COOLDOWN ?? 30),
  maxGames: Number(process.env.LIVE_MAX_GAMES ?? 6),
  minP: 0.04,
  maxP: 0.96,
  repriceBand: 0.035, // reprice when the market is > 3.5 points from the live fair price
  repriceQuietSecs: 6,
  maxLifeSecs: 50 * 60, // a segment rolls over at least this often (keeps settlement prompt)
  minLifeSecs: 10 * 60,
};

/** Share of regulation game-clock left, 0–1 (overtime counts as a sliver). */
export function remainingFrac(f: Pick<Fixture, "sport" | "league" | "period" | "clockSecs" | "phase">, shape = gameShape(f)): number {
  if (!shape) return 1;
  if (f.phase === "pre") return 1;
  if (f.phase === "FT") return 0;
  const period = f.period ?? 1;
  if (period > shape.periods) return 0.02;
  const clock = Math.min(shape.periodSecs, Math.max(0, f.clockSecs ?? shape.periodSecs));
  const left = (shape.periods - period) * shape.periodSecs + clock;
  return Math.min(1, Math.max(0.005, left / (shape.periods * shape.periodSecs)));
}

// standard normal CDF and inverse (no deps: this module is bundled for the browser)
function erf(x: number): number {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}
export const normCdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
export function normInv(p: number): number {
  let lo = -8, hi = 8;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (normCdf(m) < p) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/**
 * Model win probability from the score, the clock and the pre-game price: the final margin is
 * normal around (current margin + the pre-game edge scaled by time left), s.d. sigma·√(time left).
 */
export function modelHomeWin(f: Fixture, preHome: number): number {
  const shape = gameShape(f);
  if (!shape) return preHome;
  const rem = remainingFrac(f, shape);
  const edge = shape.sigma * normInv(Math.min(0.97, Math.max(0.03, preHome)));
  const diff = f.score.home - f.score.away;
  const sd = shape.sigma * Math.sqrt(rem);
  return normCdf((diff + edge * rem) / Math.max(sd, 0.05));
}

export interface LiveLabel {
  home: number;
  away: number;
  period: number;
}
export const liveLabel = (l: LiveLabel) => `${l.home}-${l.away}@${l.period}`;
export function parseLiveLabel(label: string): LiveLabel | null {
  const m = label.match(/^(\d+)-(\d+)@(\d+)$/);
  return m ? { home: +m[1], away: +m[2], period: +m[3] } : null;
}

export const isLiveKind = (k: string) => k.startsWith("LW:");
export const isInPlayKind = (k: string) => k.startsWith("GW:") || k.startsWith("LW:");

export type LiveSuspendReason = "score" | "period-end" | "near-certain" | "full-time" | "expired";

export type LiveAction =
  | { type: "suspend"; market: string; fixtureId: string; reason: LiveSuspendReason }
  | { type: "create"; fixtureId: string; kind: MarketKind; label: string; endTs: number; priceBps: number; seed: bigint; why: string }
  | { type: "resolve"; market: string; fixtureId: string; side: "yes" | "no"; why: string }
  | { type: "reprice"; market: string; fixtureId: string; target: number; from: number };

export interface LiveFair {
  home: number; // live home win probability
  source: "polymarket" | "espn" | "model";
}

/** Real seconds a segment should live: the estimated rest of the game, within [10, 50] min. */
export function segmentLifeSecs(f: Fixture, speed = 1): number {
  const shape = gameShape(f);
  if (!shape) return LIVE.maxLifeSecs;
  // replays run the game clock straight through (plus short breaks), so no stoppage time
  if (f.replay) return Math.round((remainingFrac(f, shape) * shape.periods * shape.periodSecs) / Math.max(speed, 1) + 4 * 60);
  const rem = remainingFrac(f, shape) * shape.wallMins * 60;
  return Math.round(Math.min(LIVE.maxLifeSecs, Math.max(LIVE.minLifeSecs, rem + 300)));
}

/**
 * Plan one US game's in-play actions. `eligible` = the house is booking this game in play
 * (auto league under the concurrency cap, or someone opened betting on it).
 */
export function planLiveWinner(f: Fixture, ms: MarketState[], now: number, fair: LiveFair | undefined, eligible: boolean, speed = 1): LiveAction[] {
  const shape = gameShape(f);
  if (!shape) return [];
  const out: LiveAction[] = [];
  const segs = ms
    .filter((m) => isLiveKind(m.parsed!.kind))
    .map((m) => ({ m, l: parseLiveLabel(m.parsed!.label), opened: Number(m.parsed!.kind.slice(3)) }))
    .filter((x) => x.l)
    .sort((a, b) => a.opened - b.opened) as { m: MarketState; l: LiveLabel; opened: number }[];

  for (const { m, l } of segs) {
    if (m.resolved) continue;
    if (!m.suspended) {
      const scoreMoved = f.score.home !== l.home || f.score.away !== l.away;
      let reason: LiveSuspendReason | null = null;
      if (f.phase === "FT") reason = "full-time";
      else if (shape.suspendOnScore && scoreMoved) reason = "score";
      else if (!shape.suspendOnScore && ((f.period ?? l.period) !== l.period || f.inBreak)) reason = "period-end";
      else if (fair && (fair.home < LIVE.minP || fair.home > LIVE.maxP)) reason = "near-certain";
      // a segment that ran its course: take the pool's liquidity back now (it can't trade anyway)
      else if (now >= m.endTs) reason = "expired";
      if (reason) out.push({ type: "suspend", market: m.address, fixtureId: f.id, reason });
    }
    if (f.phase === "FT" && now > m.endTs) {
      const yes = f.score.home > f.score.away;
      out.push({ type: "resolve", market: m.address, fixtureId: f.id, side: yes ? "yes" : "no", why: `final ${f.score.home}-${f.score.away}` });
    }
  }

  if (f.phase !== "live" || !eligible || !fair) return out;
  const suspending = new Set(out.filter((a) => a.type === "suspend").map((a) => (a as { market: string }).market));
  const open = segs.filter((x) => !x.m.resolved && !x.m.suspended && now < x.m.endTs && !suspending.has(x.m.address));

  // keep the open segment on the live price
  const cur = open[open.length - 1];
  if (cur && cur.m.price != null && Math.abs(cur.m.price - fair.home) > LIVE.repriceBand && now - cur.m.lastAccrualTs > LIVE.repriceQuietSecs) {
    out.push({ type: "reprice", market: cur.m.address, fixtureId: f.id, target: fair.home, from: cur.m.price });
  }
  // two open at once (racing loops): close all but the newest
  for (const x of open.slice(0, -1)) out.push({ type: "suspend", market: x.m.address, fixtureId: f.id, reason: "period-end" });
  if (open.length) return out;

  // open the next segment
  const latest = segs[segs.length - 1];
  const coolingDown = latest && (latest.m.suspended || suspending.has(latest.m.address)) && now - latest.m.lastAccrualTs < LIVE.cooldownSecs / Math.max(speed, 1);
  const justSuspended = latest && suspending.has(latest.m.address);
  const sameMinute = latest && latest.opened === Math.floor(now / 60);
  const breakPause = f.inBreak && !shape.suspendOnScore;
  if (justSuspended || coolingDown || sameMinute || breakPause) return out;
  if (fair.home < LIVE.minP || fair.home > LIVE.maxP) return out;
  out.push({
    type: "create",
    fixtureId: f.id,
    kind: `LW:${Math.floor(now / 60)}` as MarketKind,
    label: liveLabel({ home: f.score.home, away: f.score.away, period: f.period ?? 1 }),
    endTs: now + Math.max(330, segmentLifeSecs(f, speed)),
    priceBps: Math.round(Math.min(0.97, Math.max(0.03, fair.home)) * 10_000),
    seed: LIVE.seed,
    why: `live ${f.score.home}-${f.score.away} P${f.period ?? 1} (${fair.source} ${(fair.home * 100).toFixed(1)}%)`,
  });
  return out;
}

/**
 * Which live US games the house books in play: any game with markets (someone opened betting,
 * or a segment is already running), then auto leagues by kick-off, up to LIVE.maxGames.
 */
export function liveEligible(
  fixtures: Fixture[],
  hasMarkets: (id: string) => boolean,
  isAuto: (league: string) => boolean,
  max = LIVE.maxGames,
): Set<string> {
  const live = fixtures.filter((f) => f.phase === "live" && gameShape(f));
  const out = new Set<string>(live.filter((f) => hasMarkets(f.id) || !!f.replay).map((f) => f.id));
  const rest = live.filter((f) => !out.has(f.id) && isAuto(f.league)).sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  for (const f of rest) {
    if (out.size >= max) break;
    out.add(f.id);
  }
  return out;
}
