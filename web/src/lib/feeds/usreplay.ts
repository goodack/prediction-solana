/**
 * Replays of finished US games (NFL, NBA, NHL, college). ESPN's play-by-play gives the score, the
 * period, the game clock and (NFL / basketball) ESPN's win probability on every play, so a replay
 * re-runs the game clock at `speed`× with short real-time breaks between periods, and in-play
 * markets price off the recorded win probability, exactly as they would have live.
 */
import type { Fixture } from "./types";
import { gameShape, type GameShape } from "../live/inplay";
import { replayFixtureId, type ReplayId } from "./replay";

export interface UsPoint {
  g: number; // game-clock seconds elapsed since the start
  period: number;
  home: number;
  away: number;
  wp?: number; // ESPN home win probability after this play
  type?: string; // ESPN play type, e.g. "Field Goal Good", "End Period"
  text?: string; // play description (scoring plays only, for the suspension log)
}

export interface UsSource {
  fixture: Fixture; // the finished game
  points: UsPoint[];
  periods: number; // periods played (incl. overtime, excl. shootouts)
  preHome: number; // pre-game home win probability
  totalLine: number;
}

const OT_SECS: Record<string, number> = { football: 600, basketball: 300, hockey: 300 };

export function periodSecs(shape: GameShape, sport: string, p: number): number {
  return p <= shape.periods ? shape.periodSecs : OT_SECS[sport] ?? 300;
}

function periodStart(shape: GameShape, sport: string, p: number): number {
  let g = 0;
  for (let i = 1; i < p; i++) g += periodSecs(shape, sport, i);
  return g;
}

/** "7:04" → 424, "34.5" → 34.5 */
export function clockToSecs(s: string | undefined): number {
  if (!s) return 0;
  const m = s.match(/^(\d+):(\d+)(?:\.\d+)?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** American moneyline → implied probability. */
const mlProb = (ml: number) => (ml < 0 ? -ml / (-ml + 100) : 100 / (ml + 100));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseUsSummary(d: any, fixture: Fixture): UsSource | null {
  const shape = gameShape(fixture);
  if (!shape) return null;
  const sport = fixture.sport;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let plays: any[] = d?.plays ?? [];
  if (!plays.length && d?.drives) plays = (d.drives.previous ?? []).flatMap((dr: any) => dr.plays ?? []); // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!plays.length) return null;
  const wpBy = new Map<string, number>();
  for (const w of d?.winprobability ?? []) if (typeof w.homeWinPercentage === "number") wpBy.set(String(w.playId), w.homeWinPercentage);
  const shootout = sport === "hockey" ? 5 : Infinity;
  const points: UsPoint[] = [];
  let maxPeriod = 1;
  for (const p of plays) {
    const period = Number(p.period?.number ?? 0);
    if (!period || period >= shootout) continue;
    const len = periodSecs(shape, sport, period);
    const shown = clockToSecs(p.clock?.displayValue);
    const remaining = sport === "hockey" ? len - shown : shown; // NHL play-by-play clocks count up
    const g = periodStart(shape, sport, period) + Math.min(len, Math.max(0, len - remaining));
    const pt: UsPoint = { g, period, home: Number(p.homeScore ?? 0), away: Number(p.awayScore ?? 0), type: p.type?.text };
    if (p.scoringPlay && p.text) pt.text = String(p.text).slice(0, 120);
    const wp = wpBy.get(String(p.id));
    if (wp != null) pt.wp = wp;
    points.push(pt);
    maxPeriod = Math.max(maxPeriod, period);
  }
  points.sort((a, b) => a.g - b.g); // stable: plays at the same clock keep their order
  const pc = (d?.pickcenter ?? [])[0];
  const homeMl = Number(pc?.homeTeamOdds?.moneyLine);
  const awayMl = Number(pc?.awayTeamOdds?.moneyLine);
  let preHome = points.find((x) => x.wp != null)?.wp ?? NaN;
  if (!Number.isFinite(preHome) && Number.isFinite(homeMl)) {
    const h = mlProb(homeMl);
    const a = Number.isFinite(awayMl) ? mlProb(awayMl) : 1 - h;
    preHome = h / (h + a);
  }
  if (!Number.isFinite(preHome)) preHome = 0.55;
  const totalLine = Number(pc?.overUnder) || 0;
  return { fixture, points, periods: Math.max(maxPeriod, shape.periods), preHome, totalLine };
}

/** Real-time break after period p (half-time longer). */
function breakSecs(shape: GameShape, p: number): number {
  const half = shape.periods === 4 ? 2 : shape.periods === 2 ? 1 : 0;
  return p === half ? 90 : 40;
}

/** Real seconds after the replay's start at which game second g is played. */
export function replayRealOffset(src: UsSource, speed: number, g: number): number {
  const shape = gameShape(src.fixture)!;
  let t = 0;
  let start = 0;
  for (let p = 1; p <= src.periods; p++) {
    const len = periodSecs(shape, src.fixture.sport, p);
    if (g <= start + len) return t + (g - start) / speed;
    t += len / speed;
    if (p < src.periods) t += breakSecs(shape, p);
    start += len;
  }
  return t;
}

export function usReplayDurationSecs(src: UsSource, speed: number): number {
  const shape = gameShape(src.fixture)!;
  let t = 0;
  for (let p = 1; p <= src.periods; p++) {
    t += periodSecs(shape, src.fixture.sport, p) / speed;
    if (p < src.periods) t += breakSecs(shape, p);
  }
  return t;
}

const ORD = ["", "1st", "2nd", "3rd", "4th"];
function fmtClock(secs: number, decimals = false): string {
  if (secs < 60 && secs > 0 && decimals) return secs.toFixed(1);
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Score after the last play at or before game second g. */
function at(src: UsSource, g: number): UsPoint {
  let best: UsPoint = { g: 0, period: 1, home: 0, away: 0, wp: src.points[0]?.wp };
  for (const p of src.points) {
    if (p.g > g) break;
    best = { ...p, wp: p.wp ?? best.wp };
  }
  return best;
}

/** Project a finished US game onto "now" as a live fixture. */
export function usReplayAt(src: UsSource, r: ReplayId, nowUnix: number): Fixture {
  const f0 = src.fixture;
  const shape = gameShape(f0)!;
  const base: Fixture = {
    ...f0,
    id: replayFixtureId(r),
    kickoff: new Date(r.startUnix * 1000).toISOString(),
    replay: { startUnix: r.startUnix, speed: r.speed, sourceKickoff: f0.kickoff },
  };
  let t = nowUnix - r.startUnix;
  if (t < 0) return { ...base, phase: "pre", score: { home: 0, away: 0 }, clock: "", detail: "", periods: undefined, period: undefined, clockSecs: undefined, inBreak: false, winProb: undefined };
  /** Points per period up to game second `g` (the current period only counts what's been played). */
  const linescore = (upTo: number, g: number) => {
    const home: number[] = [], away: number[] = [];
    let ph = 0, pa = 0;
    for (let p = 1; p <= upTo; p++) {
      const s = at(src, Math.min(g, periodStart(shape, f0.sport, p) + periodSecs(shape, f0.sport, p) - 0.001));
      home.push(s.home - ph);
      away.push(s.away - pa);
      ph = s.home;
      pa = s.away;
    }
    return { home, away };
  };
  for (let p = 1; p <= src.periods; p++) {
    const len = periodSecs(shape, f0.sport, p);
    if (t < len / r.speed) {
      const into = t * r.speed;
      const s = at(src, periodStart(shape, f0.sport, p) + into);
      const left = len - into;
      const ls = linescore(p, periodStart(shape, f0.sport, p) + into);
      return {
        ...base,
        phase: "live",
        score: { home: s.home, away: s.away },
        period: p,
        clockSecs: left,
        inBreak: false,
        winProb: s.wp,
        detail: `${fmtClock(left, f0.sport === "basketball")} - ${p > shape.periods ? "OT" : ORD[p] ?? `${p}th`}`,
        clock: `${fmtClock(left, f0.sport === "basketball")} - ${p > shape.periods ? "OT" : ORD[p] ?? `${p}th`}`,
        periods: ls,
      };
    }
    t -= len / r.speed;
    if (p < src.periods) {
      const br = breakSecs(shape, p);
      if (t < br) {
        const s = at(src, periodStart(shape, f0.sport, p) + len);
        const half = br === 90;
        const label = half ? "Halftime" : `End of ${p >= shape.periods ? "Regulation" : ORD[p] ?? `${p}th`}`;
        return { ...base, phase: "live", score: { home: s.home, away: s.away }, period: p, clockSecs: 0, inBreak: true, winProb: s.wp, detail: label, clock: label, periods: linescore(p, periodStart(shape, f0.sport, p) + len) };
      }
      t -= br;
    }
  }
  return { ...base, phase: "FT", score: f0.score, detail: f0.detail || "Final", clock: "Final", periods: f0.periods, period: undefined, clockSecs: undefined, inBreak: false, winProb: undefined };
}
