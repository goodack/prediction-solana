/**
 * ESPN unofficial site API (keyless, no SLA). One scoreboard call per league-day gives fixtures,
 * live score/clock, line scores and (football) goal details, so the loop polls only that.
 */
import { LEAGUES as ALL_LEAGUES, fixtureId, leagueByCode, type League } from "../leagues";
import type { Fixture, Goal, Phase, Team } from "./types";
import { parseUsSummary, type UsSource } from "./usreplay";

const BASE = "https://site.api.espn.com/apis/site/v2/sports";
/** Back-compat: the flagship football leagues. */
export const LEAGUES = ALL_LEAGUES.filter((l) => l.auto);

/**
 * ESPN's Akamai edge sometimes answers 403 "Access Denied" to Node's HTTP client from a given
 * server IP (curl from the same IP still works), which silently emptied replays and froze
 * scores on the affected Vercel instances. site.web.api.espn.com serves the same JSON, so on a
 * failure we try the other host and stick with whichever answered for 10 minutes.
 */
const HOSTS = ["https://site.api.espn.com", "https://site.web.api.espn.com"];
let preferred = 0;
let preferredAt = 0;

async function getOnce(url: string): Promise<Response> {
  return fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (accana demo)", accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
}

/** GET an ESPN site-API URL (written against site.api.espn.com), falling back across hosts. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function espnJson(url: string): Promise<any> {
  if (preferred !== 0 && Date.now() - preferredAt > 10 * 60_000) preferred = 0;
  const path = url.replace(HOSTS[0], "");
  let lastErr: unknown;
  for (const i of [preferred, 1 - preferred]) {
    try {
      const res = await getOnce(HOSTS[i] + path);
      if (!res.ok) throw new Error(`ESPN ${res.status}`);
      const j = await res.json();
      if (i !== preferred) {
        console.warn(`ESPN: ${new URL(HOSTS[preferred]).host} failing (${(lastErr as Error)?.message}), switched to ${new URL(HOSTS[i]).host}`);
        preferred = i;
        preferredAt = Date.now();
      }
      return j;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getJson(url: string): Promise<any> {
  return espnJson(url + (url.includes("?") ? "&" : "?") + "_=" + Math.floor(Date.now() / 2000));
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
function team(c: any, lg: League): Team {
  const t = c.team ?? {};
  const name: string = t.displayName ?? t.name ?? "TBD";
  // US sports: "Lakers", "Chiefs"; football: the club's short name
  const short = lg.sport === "soccer" ? SHORT[name] ?? t.shortDisplayName ?? name : t.shortDisplayName ?? t.name ?? name;
  return {
    id: String(t.id ?? name),
    name,
    short,
    abbr: t.abbreviation ?? name.slice(0, 3).toUpperCase(),
    // scoreboard: team.logo; summary header: team.logos[]
    logo: t.logo ?? t.logos?.[0]?.href ?? (lg.sport === "soccer" ? `https://a.espncdn.com/i/teamlogos/soccer/500/${t.id}.png` : ""),
    color: t.color,
  };
}

export function parseMinute(display: string | undefined): number {
  if (!display) return 0;
  const m = display.match(/(\d+)/);
  return m ? Math.min(Number(m[1]), 120) : 0;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function phaseOf(status: any, lg: League): Phase {
  const st = status?.type?.state;
  const name: string = status?.type?.name ?? "";
  // Never settle a postponed, cancelled or abandoned match on its partial score: it stays
  // unresolved (operator voids it by hand) rather than paying out on a result that didn't happen.
  if (/POSTPONED|CANCELED|CANCELLED|ABANDONED|SUSPENDED|DELAYED/.test(name) && st !== "in") return "postponed";
  if (st === "pre") return "pre";
  if (st === "post") return "FT";
  if (lg.sport !== "soccer") return "live";
  if (name === "STATUS_HALFTIME") return "HT";
  return (status?.period ?? 1) >= 2 ? "2H" : "1H";
}

/** Period, clock, breaks and ESPN's live win probability for US sports. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function usLive(c: any): Pick<Fixture, "period" | "clockSecs" | "inBreak" | "winProb"> {
  const st = c.status ?? {};
  const name: string = st.type?.name ?? "";
  const wp = c.situation?.lastPlay?.probability?.homeWinPercentage;
  return {
    period: Number(st.period ?? 0) || undefined,
    clockSecs: st.clock != null ? Number(st.clock) : undefined,
    inBreak: /END_PERIOD|HALFTIME|END_OF_REGULATION|INTERMISSION/.test(name),
    winProb: typeof wp === "number" && wp >= 0 && wp <= 1 ? wp : undefined,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseEvent(e: any, lgOrCode: League | string): Fixture {
  const lg = typeof lgOrCode === "string" ? leagueByCode(lgOrCode) ?? ALL_LEAGUES[0] : lgOrCode;
  const c = e.competitions[0];
  const h = c.competitors.find((x: any) => x.homeAway === "home") ?? c.competitors[0]; // eslint-disable-line @typescript-eslint/no-explicit-any
  const a = c.competitors.find((x: any) => x.homeAway === "away") ?? c.competitors[1]; // eslint-disable-line @typescript-eslint/no-explicit-any
  const home = team(h, lg);
  const away = team(a, lg);
  const phase = phaseOf(c.status, lg);
  const goals: Goal[] =
    lg.sport === "soccer"
      ? (c.details ?? [])
          .filter((d: any) => d.scoringPlay && !/shootout/i.test(d.type?.text ?? "")) // eslint-disable-line @typescript-eslint/no-explicit-any
          .map((d: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
            minute: parseMinute(d.clock?.displayValue),
            display: d.clock?.displayValue ?? "",
            side: String(d.team?.id) === home.id ? "home" : "away",
            player: d.athletesInvolved?.[0]?.shortName ?? d.athletesInvolved?.[0]?.displayName,
          }))
      : [];
  const soccer = lg.sport === "soccer";
  const minute = !soccer ? 0 : phase === "pre" ? 0 : phase === "FT" ? 90 : phase === "HT" ? 45 : parseMinute(c.status?.displayClock);
  const detail: string = c.status?.type?.shortDetail ?? c.status?.type?.detail ?? "";
  const ls = (x: any) => (x?.linescores ?? []).map((p: any) => Number(p.value ?? p.displayValue ?? 0)); // eslint-disable-line @typescript-eslint/no-explicit-any
  return {
    id: fixtureId(lg, String(e.id)),
    espnId: String(e.id),
    league: lg.code,
    sport: lg.sport,
    leagueName: lg.name,
    leagueLogo: lg.logo,
    kickoff: c.date ?? e.date,
    home,
    away,
    phase,
    minute,
    clock: soccer ? (phase === "HT" ? "HT" : phase === "FT" ? "FT" : phase === "pre" ? "" : c.status?.displayClock ?? "") : phase === "live" ? detail : phase === "FT" ? "Final" : "",
    score: { home: Number(h.score ?? 0), away: Number(a.score ?? 0) },
    goals,
    detail,
    periods: soccer ? undefined : { home: ls(h), away: ls(a) },
    venue: c.venue?.fullName,
    ...(soccer ? {} : usLive(c)),
  };
}

const dayCache = new Map<string, { at: number; fixtures: Fixture[] }>();

/** One league-day of fixtures (ESPN no longer accepts date ranges). */
async function leagueDay(lg: League, day: string, ttlMs: number): Promise<Fixture[]> {
  const key = `${lg.code}:${day}`;
  const hit = dayCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.fixtures;
  try {
    const d = await getJson(`${BASE}/${lg.espn}/scoreboard?dates=${day}&limit=200`);
     
    const fixtures = (d.events ?? []).filter((e: any) => e.competitions?.[0]?.competitors?.length === 2).map((e: any) => parseEvent(e, lg)); // eslint-disable-line @typescript-eslint/no-explicit-any
    dayCache.set(key, { at: Date.now(), fixtures });
    return fixtures;
  } catch {
    return hit?.fixtures ?? [];
  }
}

export interface FetchOpts {
  leagues?: League[];
  daysBack?: number;
  daysAhead?: number;
  footballDaysAhead?: number; // football looks further ahead so the next matchweek is listed
  liveTtlMs?: number; // today's refresh for "hot" leagues
  hot?: Set<string>; // league codes that need second-by-second scores (markets open / flagship)
}

/**
 * Fixtures across leagues from `daysBack` to `daysAhead` (UTC days; `footballDaysAhead` for
 * football). Today refreshes every `liveTtlMs` for hot leagues (30 s otherwise); other days
 * every 5 minutes.
 */
export async function fetchFixtures(o: FetchOpts = {}): Promise<Fixture[]> {
  const leagues = o.leagues ?? ALL_LEAGUES;
  const today = new Date();
  const jobs: Promise<Fixture[]>[] = [];
  const ahead = o.daysAhead ?? 3;
  const footballAhead = o.footballDaysAhead ?? ahead;
  for (let i = -(o.daysBack ?? 1); i <= Math.max(ahead, footballAhead); i++) {
    const day = ymd(new Date(today.getTime() + i * 86_400_000));
    for (const lg of leagues) {
      if (i > (lg.sport === "soccer" ? footballAhead : ahead)) continue;
      const hot = lg.auto || lg.liveAuto || o.hot?.has(lg.code);
      jobs.push(leagueDay(lg, day, i === 0 || i === -1 ? (hot ? o.liveTtlMs ?? 2_500 : 30_000) : 300_000));
    }
  }
  const all = (await Promise.all(jobs)).flat();
  const seen = new Set<string>();
  return all.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true))).sort((x, y) => x.kickoff.localeCompare(y.kickoff));
}

/** A single event (replays of finished matches, or fixtures outside the window). */
export async function fetchEvent(espnId: string, lgOrCode: League | string): Promise<Fixture | null> {
  const lg = typeof lgOrCode === "string" ? leagueByCode(lgOrCode) : lgOrCode;
  if (!lg) return null;
  try {
    const d = await getJson(`${BASE}/${lg.espn}/summary?event=${espnId}`);
    const comp = d.header?.competitions?.[0];
    if (!comp) return null;
    const ev = { id: d.header.id, date: comp.date, competitions: [{ ...comp, details: comp.details ?? keyEventsToDetails(d) }] };
    return parseEvent(ev, lg);
  } catch {
    return null;
  }
}

/** ESPN's raw match summary (play-by-play, key events, win probability). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchSummary(espnId: string, code: string): Promise<any | null> {
  const lg = leagueByCode(code);
  if (!lg) return null;
  return getJson(`${BASE}/${lg.espn}/summary?event=${espnId}`).catch(() => null);
}

/** A finished US game with its play-by-play, for replays (null if not final or no plays). */
export async function fetchUsSource(espnId: string, code: string): Promise<UsSource | null> {
  const lg = leagueByCode(code);
  if (!lg || lg.sport === "soccer") return null;
  try {
    const d = await getJson(`${BASE}/${lg.espn}/summary?event=${espnId}`);
    const comp = d.header?.competitions?.[0];
    if (!comp) return null;
    const f = parseEvent({ id: d.header.id, date: comp.date, competitions: [comp] }, lg);
    if (f.phase !== "FT") return null;
    return parseUsSummary(d, f);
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
