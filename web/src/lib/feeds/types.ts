import type { Sport } from "../leagues";

/** League code (see lib/leagues.ts), e.g. "epl", "nba". */
export type LeagueSlug = string;

export interface Team {
  id: string;
  name: string;
  short: string; // e.g. "Chelsea"
  abbr: string; // e.g. "CHE"
  logo: string; // official crest (ESPN CDN)
  color?: string;
}

export interface Goal {
  minute: number; // match minute (45+2 → 45, 90+3 → 90)
  display: string; // "45'+2'"
  side: "home" | "away";
  player?: string;
}

/** Football: 1H / HT / 2H. Other sports in progress: "live". */
export type Phase = "pre" | "1H" | "HT" | "2H" | "live" | "FT" | "postponed";

export interface Fixture {
  id: string; // ESPN event id, or "R<espnId>@<startUnix>x<speed>" for a replay
  espnId: string;
  league: LeagueSlug;
  sport: Sport;
  leagueName: string;
  leagueLogo: string;
  kickoff: string; // ISO
  home: Team;
  away: Team;
  phase: Phase;
  minute: number; // 0 before kick-off
  clock: string; // display, e.g. "63'" or "HT"
  score: { home: number; away: number };
  goals: Goal[];
  detail?: string; // ESPN status text, e.g. "3rd Qtr 5:21", "Final/OT"
  periods?: { home: number[]; away: number[] }; // line scores (quarters / periods / halves)
  venue?: string;
  replay?: { startUnix: number; speed: number; sourceKickoff: string };
}
