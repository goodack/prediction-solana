/**
 * Live loop planner: a pure function from (fixtures, on-chain markets, now) to house actions.
 * The executor (tick.ts) runs suspensions first. Everything is derivable from ESPN + chain, so a
 * restarted or duplicated cron tick re-plans the same actions (and they are no-ops on-chain).
 *
 * Markets per fixture:
 *   pre-match  1X2:H / 1X2:D / 1X2:A / OU25, opened PREMATCH_HOURS before kick-off, closed
 *              (100% liquidity withdrawn) at kick-off, resolved from the full-time score.
 *   in-play    rolling goal windows GW:<openUnixMinute>, label "<start>-<end>@<h>-<a>" (score at
 *              open). A goal (score change) or the window's end suspends it; the next window opens
 *              after a cool-down at a fresh fair price. Resolved YES iff a goal lands in [start, end).
 */
import type { MarketState } from "../chain/pmamm";
import type { Fixture, Goal } from "../feeds/types";
import { goalTimelineMinute } from "../feeds/replay";
import { lambdaFromOver25, windowProb, type FairPrices } from "../feeds/fair";
import type { MarketKind } from "../chain/names";
import { prematchOpensAt } from "../schedule";
import { leagueByCode } from "../leagues";
import { liveEligible, planLiveWinner, type LiveFair, type LiveSuspendReason } from "./inplay";

/** Pre-match kinds: football 1X2 + O/U 2.5, other sports moneyline + total. */
export const isPrematchKind = (k: string) => k.startsWith("1X2:") || k === "OU25" || k.startsWith("ML:") || k === "TOT";

export const CFG = {
  prematchHours: Number(process.env.PREMATCH_HOURS ?? 48),
  prematchSeed: BigInt(process.env.PREMATCH_SEED ?? 120) * 1_000_000n, // depth from 6 h before kick-off
  earlySeed: BigInt(process.env.EARLY_SEED ?? 40) * 1_000_000n, // depth when a market opens days ahead
  topUpHours: Number(process.env.TOPUP_HOURS ?? 6),
  windowSeed: BigInt(process.env.WINDOW_SEED ?? 100) * 1_000_000n,
  windowMins: 10,
  cooldownSecs: Number(process.env.WINDOW_COOLDOWN ?? 30),
  orphanGraceSecs: 3_600,
  repriceBand: 0.05, // reprice when a pre-match price is > 5 points from fair
  repriceQuietSecs: 120, // ...and nobody has traded it for 2 minutes
};

export type Action =
  | { type: "suspend"; market: string; fixtureId: string; reason: "goal" | "window-end" | "kick-off" | "half-time" | "full-time" | LiveSuspendReason }
  | { type: "create"; fixtureId: string; kind: MarketKind; label: string; endTs: number; priceBps: number; seed: bigint; why: string }
  | { type: "resolve"; market: string; fixtureId: string; side: "yes" | "no"; why: string }
  | { type: "winddown"; market: string; fixtureId: string }
  | { type: "reprice"; market: string; fixtureId: string; target: number; from: number }
  | { type: "topup"; market: string; fixtureId: string; amount: bigint };

export interface WindowLabel {
  start: number;
  end: number;
  home: number;
  away: number;
}

export function windowLabel(w: WindowLabel): string {
  return `${w.start}-${w.end}@${w.home}-${w.away}`;
}

export function parseWindowLabel(label: string): WindowLabel | null {
  const m = label.match(/^(\d+)-(\d+)@(\d+)-(\d+)$/);
  return m ? { start: +m[1], end: +m[2], home: +m[3], away: +m[4] } : null;
}

const halfEnd = (phase: string) => (phase === "1H" ? 45 : 90);

/** Did a goal land inside the window? (A window ending at 45/90 includes added time.) */
export function goalInWindow(goals: Goal[], w: WindowLabel): boolean {
  return goals.some((g) => {
    const tl = goalTimelineMinute(g);
    const firstHalfGoal = g.minute <= 45;
    if (w.end === 45) return firstHalfGoal && tl >= w.start;
    if (w.end === 90) return !firstHalfGoal && tl >= w.start;
    return tl >= w.start && tl < w.end && (w.end <= 45 ? firstHalfGoal : !firstHalfGoal);
  });
}

/** Is the window over in match time (so NO is certain if no goal landed)? */
export function windowOver(f: Fixture, w: WindowLabel): boolean {
  if (f.phase === "pre") return false; // a replay's first window opens seconds before kick-off
  if (f.phase === "FT") return true;
  if (w.end === 45) return f.phase === "HT" || f.phase === "2H";
  if (w.end <= 45) return f.phase !== "1H" || f.minute >= w.end;
  if (w.end === 90) return false;
  return f.phase === "2H" && f.minute >= w.end;
}

export interface PlanInput {
  now: number; // unix secs
  fixtures: Fixture[];
  markets: MarketState[]; // our markets (authority = PDA)
  closed: Set<string>; // wound-down market addresses
  fair: Map<string, FairPrices>; // by fixture id (prices markets opened at)
  fairNow?: Map<string, FairPrices>; // fresh Polymarket prices for pre-match repricing
  costBasis?: Map<string, bigint>; // on-chain net collateral the pool has put into each market
  speed?: (f: Fixture) => number; // replay acceleration (1 for live)
  liveFair?: Map<string, LiveFair>; // US sports in play: live home win probability by fixture
}

const bps = (p: number) => Math.round(Math.min(0.97, Math.max(0.03, p)) * 10_000);

export function plan(i: PlanInput): Action[] {
  const out: Action[] = [];
  const byFixture = new Map<string, MarketState[]>();
  for (const m of i.markets) {
    if (!m.parsed) continue;
    const arr = byFixture.get(m.parsed.eventId) ?? [];
    arr.push(m);
    byFixture.set(m.parsed.eventId, arr);
  }
  const fixtureIds = new Set(i.fixtures.map((f) => f.id));
  const liveIds = liveEligible(i.fixtures, (id) => byFixture.has(id), (code) => !!leagueByCode(code)?.liveAuto);

  for (const f of i.fixtures) {
    const ms = byFixture.get(f.id) ?? [];
    const has = (k: string) => ms.find((m) => m.parsed!.kind === k);
    const speed = i.speed?.(f) ?? 1;
    const ko = Math.floor(new Date(f.kickoff).getTime() / 1000);
    const fair = i.fair.get(f.id);

    // ---- pre-match: create. Trading ends on-chain at kick-off (end_ts = kick-off), so nobody
    // can trade a pre-match market in play, even directly on the pm-AMM.
    // Flagship leagues open automatically; any other fixture opens on demand (its first market
    // is created by /api/markets/open) and the loop completes the set.
    const lg = leagueByCode(f.league);
    const opens = f.replay ? 0 : prematchOpensAt(f.kickoff, CFG.prematchHours);
    const wanted = f.replay || lg?.auto || ms.some((m) => isPrematchKind(m.parsed!.kind));
    if (wanted && f.phase === "pre" && i.now >= opens && ko - i.now > 420 && fair) {
      const endTs = ko;
      const line = fair.totalLine ?? lg?.totalLine ?? 0;
      const want: [MarketKind, string, number][] =
        f.sport === "soccer" || !f.sport
          ? [
              ["1X2:H", f.home.short, fair.home],
              ["1X2:D", "Draw", fair.draw],
              ["1X2:A", f.away.short, fair.away],
              ["OU25", "Over 2.5", fair.over25],
            ]
          : [
              ["ML:H", f.home.short, fair.home],
              ["ML:A", f.away.short, fair.away],
              ["TOT", String(line), fair.over25],
            ];
      for (const [kind, label, p] of want) {
        // thin far out, full depth near kick-off (topped up below)
        const seed = ko - i.now > CFG.topUpHours * 3600 && !f.replay ? CFG.earlySeed : CFG.prematchSeed;
        if (!has(kind)) out.push({ type: "create", fixtureId: f.id, kind, label, endTs, priceBps: bps(p), seed, why: "pre-match" });
      }
    }

    // ---- pre-match: pull drifted prices back to the live fair price (Polymarket only)
    const now = i.fairNow?.get(f.id);
    if (f.phase === "pre" && now?.source === "polymarket") {
      const target: Record<string, number> = { "1X2:H": now.home, "1X2:D": now.draw, "1X2:A": now.away, OU25: now.over25, "ML:H": now.home, "ML:A": now.away };
      // a total's fair price only applies if Polymarket's line is the one we opened at
      const tot = ms.find((m) => m.parsed!.kind === "TOT");
      if (tot && now.totalLine != null && Number(tot.parsed!.label) === now.totalLine) target.TOT = now.over25;
      for (const m of ms) {
        const t = target[m.parsed!.kind];
        if (t == null || m.resolved || m.suspended || m.price == null) continue;
        if (Math.abs(m.price - t) > CFG.repriceBand && i.now - m.lastAccrualTs > CFG.repriceQuietSecs && ko - i.now > 300) {
          out.push({ type: "reprice", market: m.address, fixtureId: f.id, target: t, from: m.price });
        }
      }
    }

    // ---- pre-match: top early markets up to full depth in the last hours before kick-off
    if (f.phase === "pre" && ko - i.now <= CFG.topUpHours * 3600 && ko - i.now > 600 && i.costBasis) {
      for (const m of ms) {
        const k = m.parsed!.kind;
        if (!isPrematchKind(k) || m.resolved || m.suspended) continue;
        const cost = i.costBasis.get(m.address);
        if (cost == null) continue;
        const gap = CFG.prematchSeed - cost;
        if (gap > CFG.prematchSeed / 4n) out.push({ type: "topup", market: m.address, fixtureId: f.id, amount: gap });
      }
    }

    // ---- pre-match: close at kick-off, resolve at full time
    for (const m of ms) {
      const k = m.parsed!.kind;
      if (!isPrematchKind(k)) continue;
      // withdraw the pool's liquidity just before kick-off, while the market can still be traded
      if (!m.resolved && !m.suspended && (f.phase !== "pre" || i.now >= ko - 90)) out.push({ type: "suspend", market: m.address, fixtureId: f.id, reason: "kick-off" });
      if (!m.resolved && f.phase === "FT" && i.now > m.endTs) {
        const { home: h, away: a } = f.score;
        const yes =
          k === "1X2:H" || k === "ML:H" ? h > a : k === "1X2:D" ? h === a : k === "1X2:A" || k === "ML:A" ? a > h : k === "TOT" ? h + a > Number(m.parsed!.label) : h + a >= 3;
        out.push({ type: "resolve", market: m.address, fixtureId: f.id, side: yes ? "yes" : "no", why: `FT ${h}-${a}` });
      }
    }

    // ---- in-play "To win" segments (US sports)
    if (f.sport && f.sport !== "soccer") out.push(...planLiveWinner(f, ms, i.now, i.liveFair?.get(f.id), liveIds.has(f.id), speed));

    // ---- in-play windows
    const windows = ms
      .filter((m) => m.parsed!.kind.startsWith("GW:"))
      .map((m) => ({ m, w: parseWindowLabel(m.parsed!.label), opened: Number(m.parsed!.kind.slice(3)) }))
      .filter((x) => x.w)
      .sort((a, b) => a.opened - b.opened) as { m: MarketState; w: WindowLabel; opened: number }[];

    for (const { m, w } of windows) {
      if (m.resolved) continue;
      const scored = goalInWindow(f.goals, w);
      if (!m.suspended) {
        const scoreMoved = f.score.home !== w.home || f.score.away !== w.away;
        if (scoreMoved) out.push({ type: "suspend", market: m.address, fixtureId: f.id, reason: "goal" });
        else if (f.phase === "FT") out.push({ type: "suspend", market: m.address, fixtureId: f.id, reason: "full-time" });
        else if (f.phase === "HT") out.push({ type: "suspend", market: m.address, fixtureId: f.id, reason: "half-time" });
        else if (windowOver(f, w)) out.push({ type: "suspend", market: m.address, fixtureId: f.id, reason: "window-end" });
      }
      if (i.now > m.endTs && (scored || windowOver(f, w))) {
        out.push({ type: "resolve", market: m.address, fixtureId: f.id, side: scored ? "yes" : "no", why: scored ? "goal in window" : "no goal" });
      }
    }

    // overlap guard: if two windows are ever open at once (two loops raced), close all but the newest
    const openWins = windows.filter((x) => !x.m.resolved && !x.m.suspended);
    for (const x of openWins.slice(0, -1)) {
      if (!out.some((a) => a.type === "suspend" && a.market === x.m.address)) out.push({ type: "suspend", market: x.m.address, fixtureId: f.id, reason: "window-end" });
    }

    // In-play goal windows only where the house has a book: flagship leagues, replays, and
    // fixtures someone opened betting on (never every live match in every covered league).
    const live = (f.phase === "1H" || f.phase === "2H") && !!wanted;
    const latest = windows[windows.length - 1];
    const openWindow = [...windows].reverse().find((x) => !x.m.resolved && !x.m.suspended);
    const willSuspend = openWindow && out.some((a) => a.type === "suspend" && a.market === openWindow.m.address);
    if (live && (!openWindow || willSuspend)) {
      const coolingDown = latest && latest.m.suspended && i.now - latest.m.lastAccrualTs < CFG.cooldownSecs;
      const start = Math.max(f.minute + 1, f.phase === "2H" ? 46 : 1);
      // windows never span half-time (and none open in first-half added time)
      const end = Math.min(start + CFG.windowMins, halfEnd(f.phase));
      const sameMinute = latest && latest.opened === Math.floor(i.now / 60);
      if (!willSuspend && !coolingDown && !sameMinute && end - start >= 3) {
        const lambda = lambdaFromOver25(fair?.over25 ?? 0.55);
        const extra = end === 45 || end === 90 ? 3 : 0;
        const p = windowProb(lambda, start, end - start + extra);
        const realSecs = Math.round(((end - start + extra + 4) * 60) / speed);
        const kind = `GW:${Math.floor(i.now / 60)}` as MarketKind;
        out.push({
          type: "create",
          fixtureId: f.id,
          kind,
          label: windowLabel({ start, end, home: f.score.home, away: f.score.away }),
          endTs: i.now + Math.max(330, realSecs),
          priceBps: bps(p),
          seed: CFG.windowSeed,
          why: `window ${start}-${end}'`,
        });
      }
    }
  }

  // ---- wind down resolved markets that still count as open; resolve orphans
  for (const m of i.markets) {
    if (m.resolved && !i.closed.has(m.address)) out.push({ type: "winddown", market: m.address, fixtureId: m.parsed?.eventId ?? "?" });
    const fid = m.parsed?.eventId;
    // orphans: only markets whose fixture key isn't an ESPN id or a replay (e.g. test markets);
    // a failed ESPN fetch must never resolve a real fixture's market
    const realFixture = !!fid && (/^([a-z0-9]+:)?\d+$/.test(fid) || fid.startsWith("R"));
    if (!m.resolved && !realFixture && (!fid || !fixtureIds.has(fid)) && i.now > m.endTs + CFG.orphanGraceSecs) {
      out.push({ type: "resolve", market: m.address, fixtureId: fid ?? "?", side: "no", why: "orphan (no fixture)" });
    }
  }

  const order = { suspend: 0, resolve: 1, winddown: 2, create: 3, topup: 4, reprice: 5 } as const;
  return out.sort((a, b) => order[a.type] - order[b.type]);
}
