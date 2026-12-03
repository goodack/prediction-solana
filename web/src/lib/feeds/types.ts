export type LeagueSlug = "eng.1" | "uefa.champions";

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

export type Phase = "pre" | "1H" | "HT" | "2H" | "FT" | "postponed";

export interface Fixture {
  id: string; // ESPN event id, or "R<espnId>@<startUnix>x<speed>" for a replay
  espnId: string;
  league: LeagueSlug;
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
  replay?: { startUnix: number; speed: number; sourceKickoff: string };
}
