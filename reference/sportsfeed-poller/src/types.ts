// Normalised match-event stream. Every source adapter emits these; the UI,
// market engine (suspend/reprice) and settlement only ever see this shape.

export type Sport = "soccer" | "nfl";
export type Side = "home" | "away";

export type MatchEventType =
  | "kickoff"          // match (or 2nd half / OT) started; period tells which
  | "goal"             // soccer goal (incl. penalty / own goal; detail says which)
  | "card"             // soccer yellow / red
  | "sub"              // soccer substitution (UI only)
  | "halftime"         // HT whistle (soccer) or NFL halftime
  | "period_end"       // NFL end of quarter
  | "fulltime"         // FT / final, incl. after ET/OT
  | "td"               // NFL touchdown
  | "fg"               // NFL field goal good
  | "safety"           // NFL safety
  | "score_change"     // fallback: score moved but no typed event yet (fastest signal)
  | "status"         // provider status transition (raw)
  | "var";             // reserved: disallowed goal / correction (score went DOWN)

export interface MatchEvent {
  id: string;              // stable, source-scoped: "espn:soccer:401879230:55872276"
  matchId: string;         // our match id: "espn:401879230"
  sport: Sport;
  type: MatchEventType;
  team?: Side;
  teamName?: string;
  minute?: string;         // soccer: "38'", "90'+5'"; NFL: "Q2 0:06"
  period?: number;
  score: { home: number; away: number }; // score AFTER this event
  detail?: string;         // "header", "penalty", "yellow", "red", "Rushing Touchdown" ...
  player?: string;
  text?: string;
  sourceTs?: string;       // provider wallclock for the event (ISO), if given
  seenAt: string;          // when OUR poller first saw it (ISO)
  lagMs?: number;          // seenAt - sourceTs (provider->us propagation)
  source: "espn";
}

export interface MatchMeta {
  matchId: string;
  sport: Sport;
  league: string;
  home: { id: string; name: string; abbr: string };
  away: { id: string; name: string; abbr: string };
  kickoff: string;
  status: string;          // provider status e.g. STATUS_SECOND_HALF
  clock?: string;
  score: { home: number; away: number };
}
