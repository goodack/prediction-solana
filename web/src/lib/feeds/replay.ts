/**
 * Replay: a finished match re-run in accelerated time as a virtual live fixture. The replay's
 * schedule is encoded in its fixture id ("R<espnId>@<startUnix>x<speed>"), which is also the
 * fixture key of its on-chain markets, so the chain itself is the schedule (no database).
 */
import type { Fixture, Goal, Phase } from "./types";

export const HT_REAL_SECS = 120;
const FIRST_HALF_MIN = 47; // 45 + 2 added
const SECOND_HALF_MIN = 48; // 45 + 3 added

export interface ReplayId {
  espnId: string;
  startUnix: number;
  speed: number;
  /** League code for non-flagship replays (US sports): id "R<league>-<espnId>@<start>x<speed>". */
  league?: string;
}

export function replayFixtureId(r: ReplayId): string {
  return `R${r.league ? `${r.league}-` : ""}${r.espnId}@${r.startUnix}x${r.speed}`;
}

export function parseReplayId(id: string): ReplayId | null {
  const m = id.match(/^R(?:([a-z0-9]+)-)?(\d+)@(\d+)x(\d+)$/);
  if (!m) return null;
  return { espnId: m[2], startUnix: Number(m[3]), speed: Number(m[4]), ...(m[1] ? { league: m[1] } : {}) };
}

/** Timeline minute of a goal (stoppage-time goals sit just after 45 / 90). */
export function goalTimelineMinute(g: Goal): number {
  const added = Number(g.display.match(/\+(\d+)/)?.[1] ?? 0);
  if (g.minute === 45 && added) return 45 + Math.min(added, 2);
  if (g.minute === 90 && added) return 90 + Math.min(added, 3);
  return g.minute;
}

export function replayDurationSecs(speed: number): number {
  return ((FIRST_HALF_MIN + SECOND_HALF_MIN) * 60) / speed + HT_REAL_SECS;
}

/** Project a finished source fixture onto "now" as a live fixture. */
export function replayAt(source: Fixture, r: ReplayId, nowUnix: number): Fixture {
  const t = nowUnix - r.startUnix;
  const h1 = (FIRST_HALF_MIN * 60) / r.speed;
  const h2 = (SECOND_HALF_MIN * 60) / r.speed;
  let phase: Phase;
  let tl: number; // timeline minute (can exceed 45/90 in added time)
  if (t < 0) {
    phase = "pre";
    tl = 0;
  } else if (t < h1) {
    phase = "1H";
    tl = (t * r.speed) / 60;
  } else if (t < h1 + HT_REAL_SECS) {
    phase = "HT";
    tl = 47;
  } else if (t < h1 + HT_REAL_SECS + h2) {
    phase = "2H";
    tl = 45 + ((t - h1 - HT_REAL_SECS) * r.speed) / 60;
  } else {
    phase = "FT";
    tl = 93;
  }
  const inFirst = phase === "1H" || phase === "HT";
  const goals = source.goals.filter((g) => {
    const gm = goalTimelineMinute(g);
    if (phase === "pre") return false;
    if (phase === "FT") return true;
    if (inFirst) return gm <= Math.min(tl, 47) && g.minute <= 45;
    return g.minute <= 45 || gm <= tl;
  });
  const score = {
    home: goals.filter((g) => g.side === "home").length,
    away: goals.filter((g) => g.side === "away").length,
  };
  const minute = phase === "pre" ? 0 : phase === "FT" ? 90 : phase === "HT" ? 45 : Math.max(1, Math.floor(Math.min(tl, phase === "1H" ? 45 : 90)));
  const added = phase === "1H" && tl > 45 ? Math.ceil(tl - 45) : phase === "2H" && tl > 90 ? Math.ceil(tl - 90) : 0;
  const clock =
    phase === "pre" ? "" : phase === "HT" ? "HT" : phase === "FT" ? "FT" : added ? `${phase === "1H" ? 45 : 90}'+${added}'` : `${Math.max(1, Math.ceil(tl))}'`;
  return {
    ...source,
    id: replayFixtureId(r),
    kickoff: new Date(r.startUnix * 1000).toISOString(),
    phase,
    minute,
    clock,
    score,
    goals,
    replay: { startUnix: r.startUnix, speed: r.speed, sourceKickoff: source.kickoff },
  };
}
