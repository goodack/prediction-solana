// ESPN unofficial "site" API adapter. Keyless. Two endpoints:
//   scoreboard: https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/scoreboard[?dates=YYYYMMDD]
//   summary:    https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/summary?event={id}
// sport = "soccer" (league eng.1, or "all" for any soccer league) | "football" (league nfl)
// Undocumented + no SLA: wrap everything defensively.

import type { MatchEvent, MatchEventType, MatchMeta, Side, Sport } from "./types.ts";

const BASE = "https://site.api.espn.com/apis/site/v2/sports";

export function espnPath(sport: Sport, league: string): string {
  return sport === "nfl" ? `${BASE}/football/${league || "nfl"}` : `${BASE}/soccer/${league || "eng.1"}`;
}

export async function fetchJson(url: string): Promise<any> {
  // cache-buster: ESPN's CDN sends cache-control max-age=3..7; a unique query
  // param avoids getting a stale edge copy.
  const u = url + (url.includes("?") ? "&" : "?") + "_=" + Date.now();
  const res = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 sportsfeed-spike" } });
  if (!res.ok) throw new Error(`ESPN ${res.status} ${url}`);
  return res.json();
}

export const fetchSummary = (sport: Sport, league: string, eventId: string) =>
  fetchJson(`${espnPath(sport, league)}/summary?event=${eventId}`);

export const fetchScoreboard = (sport: Sport, league: string, dates?: string) =>
  fetchJson(`${espnPath(sport, league)}/scoreboard${dates ? `?dates=${dates}` : ""}`);

// ---------- meta ----------

export function parseMeta(summary: any, sport: Sport): MatchMeta {
  const comp = summary.header.competitions[0];
  const side = (ha: Side) => comp.competitors.find((c: any) => c.homeAway === ha);
  const h = side("home"), a = side("away");
  const team = (c: any) => ({ id: String(c.team.id), name: c.team.displayName, abbr: c.team.abbreviation });
  return {
    matchId: `espn:${summary.header.id}`,
    sport,
    league: summary.header.league?.slug ?? "",
    home: team(h),
    away: team(a),
    kickoff: comp.date,
    status: comp.status.type.name,
    clock: comp.status.displayClock ?? comp.status.type.shortDetail,
    score: { home: Number(h.score ?? 0), away: Number(a.score ?? 0) },
  };
}

function sideOf(meta: MatchMeta, teamId?: string | number): Side | undefined {
  if (teamId == null) return undefined;
  const id = String(teamId);
  return id === meta.home.id ? "home" : id === meta.away.id ? "away" : undefined;
}

// ---------- soccer ----------

const SOCCER_MAP: Record<string, { type: MatchEventType; detail?: string }> = {
  "kickoff": { type: "kickoff" },
  "start-2nd-half": { type: "kickoff" },
  "start-extra-time": { type: "kickoff", detail: "extra-time" },
  "halftime": { type: "halftime" },
  "goal": { type: "goal" },
  "goal---header": { type: "goal", detail: "header" },
  "goal---volley": { type: "goal", detail: "volley" },
  "goal---free-kick": { type: "goal", detail: "free-kick" },
  "penalty---scored": { type: "goal", detail: "penalty" },
  "own-goal": { type: "goal", detail: "own-goal" },
  "yellow-card": { type: "card", detail: "yellow" },
  "red-card": { type: "card", detail: "red" },
  "yellow-red-card": { type: "card", detail: "second-yellow-red" },
  "substitution": { type: "sub" },
};

// "Goal! Crystal Palace 0, Hull City 1. Oliver McBurnie (Hull City) header ..."
const GOAL_TEXT = /Goal!\s+(.+?)\s+(\d+),\s+(.+?)\s+(\d+)\./;
const PLAYER_TEXT = /^(?:Goal![^.]*\.\s+)?(?:Substitution, [^.]*\.\s+)?([^(]+?)\s+\(/;

export function normaliseSoccer(summary: any, seenAt: string): { meta: MatchMeta; events: MatchEvent[] } {
  const meta = parseMeta(summary, "soccer");
  const events: MatchEvent[] = [];
  const running = { home: 0, away: 0 };
  for (const k of summary.keyEvents ?? []) {
    const m = SOCCER_MAP[k.type?.type];
    if (!m) continue; // delays, end-regular-time, penalty-missed... ignored for now
    const team = sideOf(meta, k.team?.id);
    if (m.type === "goal") {
      // ESPN text: "Goal! <home short name> h, <away short name> a." (home first; names may be
      // short forms e.g. "Jeonbuk Motors" vs displayName "Jeonbuk Hyundai Motors").
      // Use the text if consistent with the scoring side, else fall back to a tally.
      const g = GOAL_TEXT.exec(k.text ?? "");
      const tally = { ...running };
      if (team) tally[team]++;
      const cand = g ? { home: Number(g[2]), away: Number(g[4]) } : null;
      const ok = (c: { home: number; away: number } | null) =>
        !!c && c.home + c.away === running.home + running.away + 1 && (!team || c[team] === tally[team] || m.detail === "own-goal");
      if (cand && ok(cand)) Object.assign(running, cand);
      else if (cand && ok({ home: cand.away, away: cand.home })) Object.assign(running, { home: cand.away, away: cand.home });
      else Object.assign(running, tally);
    }
    const ev: MatchEvent = {
      id: `espn:soccer:${summary.header.id}:${k.id}`,
      matchId: meta.matchId,
      sport: "soccer",
      type: m.type,
      team,
      teamName: k.team?.displayName,
      minute: k.clock?.displayValue || undefined,
      period: k.period?.number,
      score: { ...running },
      detail: m.detail ?? (k.type.type === "start-2nd-half" ? "2nd-half" : undefined),
      player: PLAYER_TEXT.exec(k.text ?? "")?.[1]?.trim(),
      text: k.text || k.type?.text,
      sourceTs: k.wallclock,
      seenAt,
      source: "espn",
    };
    events.push(ev);
  }
  if (summary.header.competitions[0].status.type.completed) {
    events.push(statusEvent(meta, "fulltime", seenAt, "soccer"));
  }
  return { meta, events };
}

// ---------- NFL ----------

const NFL_PLAY_MAP: Record<string, { type: MatchEventType }> = {
  TD: { type: "td" },
  FG: { type: "fg" },
  SF: { type: "safety" },
  EP: { type: "period_end" },
  EH: { type: "halftime" },
  EG: { type: "fulltime" },
};

export function normaliseNfl(summary: any, seenAt: string): { meta: MatchMeta; events: MatchEvent[] } {
  const meta = parseMeta(summary, "nfl");
  const events: MatchEvent[] = [];
  const plays: any[] = [];
  for (const d of summary.drives?.previous ?? []) plays.push(...(d.plays ?? []));
  for (const p of summary.drives?.current?.plays ?? []) plays.push(p);
  const scoring = new Map<string, any>((summary.scoringPlays ?? []).map((s: any) => [String(s.id), s]));

  let sawKickoff = false;
  let lastPeriod = 0;
  for (const p of plays) {
    const period = p.period?.number ?? 0;
    if (!sawKickoff || period !== lastPeriod) {
      // first play of game / 2nd half / OT => kickoff marker
      if (!sawKickoff || period === 3 || period >= 5) {
        events.push({
          id: `espn:nfl:${summary.header.id}:kickoff:${period}`,
          matchId: meta.matchId, sport: "nfl", type: "kickoff", period,
          minute: `Q${period} ${p.clock?.displayValue ?? ""}`.trim(),
          score: { home: p.homeScore ?? 0, away: p.awayScore ?? 0 },
          detail: period === 1 ? "start" : period === 3 ? "2nd-half" : "overtime",
          sourceTs: p.wallclock, seenAt, source: "espn",
        });
      }
      sawKickoff = true;
      lastPeriod = period;
    }
    const s = scoring.get(String(p.id));
    const abbr: string | undefined = s?.type?.abbreviation ?? p.type?.abbreviation;
    const m = abbr ? NFL_PLAY_MAP[abbr] : undefined;
    if (!m) continue;
    if ((m.type === "td" || m.type === "fg" || m.type === "safety") && !s && !p.scoringPlay) continue;
    events.push({
      id: `espn:nfl:${summary.header.id}:${p.id}`,
      matchId: meta.matchId, sport: "nfl", type: m.type,
      team: s ? sideOf(meta, s.team?.id) : undefined,
      teamName: s?.team?.displayName,
      minute: `Q${period} ${p.clock?.displayValue ?? ""}`.trim(),
      period,
      score: { home: s?.homeScore ?? p.homeScore ?? 0, away: s?.awayScore ?? p.awayScore ?? 0 },
      detail: s?.type?.text ?? p.type?.text,
      text: s?.text ?? p.text,
      sourceTs: p.wallclock,
      seenAt, source: "espn",
    });
  }
  // live: status-derived halftime / final if play-by-play hasn't caught up
  const st = meta.status;
  if (st === "STATUS_HALFTIME" && !events.some((e) => e.type === "halftime"))
    events.push(statusEvent(meta, "halftime", seenAt, "nfl"));
  if (st === "STATUS_FINAL" && !events.some((e) => e.type === "fulltime"))
    events.push(statusEvent(meta, "fulltime", seenAt, "nfl"));
  return { meta, events };
}

function statusEvent(meta: MatchMeta, type: MatchEventType, seenAt: string, sport: Sport): MatchEvent {
  return {
    id: `${meta.matchId}:status:${type}`,
    matchId: meta.matchId, sport, type, score: { ...meta.score },
    detail: meta.status, seenAt, source: "espn",
  };
}

export function normalise(summary: any, sport: Sport, seenAt = new Date().toISOString()) {
  return sport === "nfl" ? normaliseNfl(summary, seenAt) : normaliseSoccer(summary, seenAt);
}
