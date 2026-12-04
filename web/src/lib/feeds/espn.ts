/**
 * ESPN unofficial site API (keyless, no SLA). One scoreboard call per league gives fixtures,
 * live score/clock and goal details for every match, so the live loop polls only that.
 */
import type { Fixture, Goal, LeagueSlug, Phase, Team } from "./types";

const BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";
export const LEAGUES: LeagueSlug[] = ["eng.1", "uefa.champions"];

export const LEAGUE_META: Record<LeagueSlug, { name: string; logo: string; logoDark: string }> = {
  "eng.1": {
    name: "Premier League",
    logo: "https://a.espncdn.com/i/leaguelogos/soccer/500/23.png",
    logoDark: "https://a.espncdn.com/i/leaguelogos/soccer/500-dark/23.png",
  },
  "uefa.champions": {
    name: "Champions League",
    logo: "https://a.espncdn.com/i/leaguelogos/soccer/500/2.png",
    logoDark: "https://a.espncdn.com/i/leaguelogos/soccer/500-dark/2.png",
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getJson(url: string): Promise<any> {
  const u = url + (url.includes("?") ? "&" : "?") + "_=" + Math.floor(Date.now() / 2000);
  const res = await fetch(u, {
    headers: { "user-agent": "Mozilla/5.0 (accana demo)", accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`ESPN ${res.status}`);
  return res.json();
}

export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

const SHORT: Record<string, string> = {
  "AFC Bournemouth": "Bournemouth",
  "Brighton & Hove Albion": "Brighton",
  "Manchester United": "Man United",
  "Manchester City": "Man City",
  "Nottingham Forest": "Nott'm Forest",
  "Tottenham Hotspur": "Spurs",
  "Wolverhampton Wanderers": "Wolves",
  "West Ham United": "West Ham",
  "Newcastle United": "Newcastle",
  "Leeds United": "Leeds",
  "Ipswich Town": "Ipswich",
  "Coventry City": "Coventry",
  "Hull City": "Hull",
  "Paris Saint-Germain": "PSG",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function team(c: any): Team {
  const t = c.team;
  return {
    id: String(t.id),
    name: t.displayName,
    short: SHORT[t.displayName] ?? t.shortDisplayName ?? t.displayName,
    abbr: t.abbreviation,
    logo: t.logo ?? `https://a.espncdn.com/i/teamlogos/soccer/500/${t.id}.png`,
    color: t.color,
  };
}

export function parseMinute(display: string | undefined): number {
  if (!display) return 0;
  const m = display.match(/(\d+)/);
  return m ? Math.min(Number(m[1]), 120) : 0;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function phaseOf(status: any): Phase {
  const st = status?.type?.state;
  const name: string = status?.type?.name ?? "";
  if (name.includes("POSTPONED") || name.includes("CANCELED") || name.includes("ABANDONED")) return "postponed";
  if (st === "pre") return "pre";
  if (st === "post") return "FT";
  if (name === "STATUS_HALFTIME") return "HT";
  return (status?.period ?? 1) >= 2 ? "2H" : "1H";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseEvent(e: any, league: LeagueSlug): Fixture {
  const c = e.competitions[0];
  const h = c.competitors.find((x: any) => x.homeAway === "home"); // eslint-disable-line @typescript-eslint/no-explicit-any
  const a = c.competitors.find((x: any) => x.homeAway === "away"); // eslint-disable-line @typescript-eslint/no-explicit-any
  const home = team(h);
  const away = team(a);
  const phase = phaseOf(c.status);
  const goals: Goal[] = (c.details ?? [])
    .filter((d: any) => d.scoringPlay && !/shootout/i.test(d.type?.text ?? "")) // eslint-disable-line @typescript-eslint/no-explicit-any
    .map((d: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      minute: parseMinute(d.clock?.displayValue),
      display: d.clock?.displayValue ?? "",
      side: String(d.team?.id) === home.id ? "home" : "away",
      player: d.athletesInvolved?.[0]?.shortName ?? d.athletesInvolved?.[0]?.displayName,
    }));
  const minute = phase === "pre" ? 0 : phase === "FT" ? 90 : phase === "HT" ? 45 : parseMinute(c.status?.displayClock);
  return {
    id: String(e.id),
    espnId: String(e.id),
    league,
    leagueName: LEAGUE_META[league].name,
    leagueLogo: LEAGUE_META[league].logo,
    kickoff: c.date ?? e.date,
    home,
    away,
    phase,
    minute,
    clock: phase === "HT" ? "HT" : phase === "FT" ? "FT" : phase === "pre" ? "" : c.status?.displayClock ?? "",
    score: { home: Number(h.score ?? 0), away: Number(a.score ?? 0) },
    goals,
  };
}

const dayCache = new Map<string, { at: number; fixtures: Fixture[] }>();

/** One league-day of fixtures (ESPN no longer accepts date ranges). */
async function leagueDay(lg: LeagueSlug, day: string, ttlMs: number): Promise<Fixture[]> {
  const key = `${lg}:${day}`;
  const hit = dayCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.fixtures;
  try {
    const d = await getJson(`${BASE}/${lg}/scoreboard?dates=${day}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fixtures = (d.events ?? []).map((e: any) => parseEvent(e, lg));
    dayCache.set(key, { at: Date.now(), fixtures });
    return fixtures;
  } catch {
    return hit?.fixtures ?? [];
  }
}

/**
 * Fixtures for both leagues from `daysBack` to `daysAhead` (UTC days). Yesterday/today refresh
 * every `liveTtlMs` (live scores); future days every 5 minutes.
 */
export async function fetchFixtures(daysBack = 1, daysAhead = 3, liveTtlMs = 2_500): Promise<Fixture[]> {
  const today = new Date();
  const jobs: Promise<Fixture[]>[] = [];
  for (let i = -daysBack; i <= daysAhead; i++) {
    const day = ymd(new Date(today.getTime() + i * 86_400_000));
    // today is live; past days are finished (results), future days rarely change
    for (const lg of LEAGUES) jobs.push(leagueDay(lg, day, i === 0 ? liveTtlMs : 300_000));
  }
  const all = (await Promise.all(jobs)).flat();
  const seen = new Set<string>();
  return all.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true))).sort((x, y) => x.kickoff.localeCompare(y.kickoff));
}

/** A single event (used for replays of finished matches). */
export async function fetchEvent(espnId: string, league: LeagueSlug): Promise<Fixture | null> {
  try {
    const d = await getJson(`${BASE}/${league}/summary?event=${espnId}`);
    const comp = d.header?.competitions?.[0];
    if (!comp) return null;
    const ev = { id: d.header.id, date: comp.date, competitions: [{ ...comp, details: comp.details ?? keyEventsToDetails(d) }] };
    return parseEvent(ev, league);
  } catch {
    return null;
  }
}

// summary has goals in keyEvents rather than competitions[0].details
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function keyEventsToDetails(d: any) {
  return (d.keyEvents ?? [])
    .filter((k: any) => k.scoringPlay) // eslint-disable-line @typescript-eslint/no-explicit-any
    .map((k: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      scoringPlay: true,
      type: k.type,
      clock: k.clock,
      team: k.team,
      athletesInvolved: k.participants?.map((p: any) => p.athlete), // eslint-disable-line @typescript-eslint/no-explicit-any
    }));
}
