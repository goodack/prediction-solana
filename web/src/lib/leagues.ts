/**
 * The competitions Accana covers. Client-safe.
 *  - auto: flagship: markets open automatically 48 h before kick-off, topped up to full depth
 *  - autoHours: markets open automatically this many hours before kick-off (thin seeds, when
 *    Polymarket prices the game, within the loop's capital/SOL budget)
 *  - neither (college sports): markets open on demand ("Open betting")
 * Fixture ids: flagship football keeps the bare ESPN id (back-compat); every other league uses
 * "<code>:<espnId>" so the loop knows which feed to read.
 */
export type Sport = "soccer" | "football" | "basketball" | "hockey";

export interface League {
  code: string; // short code used in fixture ids
  espn: string; // ESPN path "sport/league"
  sport: Sport;
  name: string;
  short: string;
  logo: string;
  polyTags: string[]; // Polymarket Gamma tag slugs with game markets
  auto: boolean;
  autoHours?: number;
  totalLine?: number; // default totals line when Polymarket has none (non-soccer)
  pointsWord?: string; // "points" / "goals"
}

const L = (l: League) => l;
const soccerLogo = (id: number) => `https://a.espncdn.com/i/leaguelogos/soccer/500/${id}.png`;

export const LEAGUES: League[] = [
  L({ code: "epl", espn: "soccer/eng.1", sport: "soccer", name: "Premier League", short: "EPL", logo: soccerLogo(23), polyTags: ["epl"], auto: true }),
  L({ code: "ucl", espn: "soccer/uefa.champions", sport: "soccer", name: "Champions League", short: "UCL", logo: soccerLogo(2), polyTags: ["ucl"], auto: true }),
  L({ code: "uel", espn: "soccer/uefa.europa", sport: "soccer", name: "Europa League", short: "UEL", logo: soccerLogo(2310), polyTags: ["uel"], auto: false, autoHours: 24 }),
  L({ code: "lal", espn: "soccer/esp.1", sport: "soccer", name: "LaLiga", short: "LaLiga", logo: soccerLogo(15), polyTags: ["la-liga"], auto: false, autoHours: 24 }),
  L({ code: "sea", espn: "soccer/ita.1", sport: "soccer", name: "Serie A", short: "Serie A", logo: soccerLogo(12), polyTags: ["serie-a", "sea"], auto: false, autoHours: 24 }),
  L({ code: "bun", espn: "soccer/ger.1", sport: "soccer", name: "Bundesliga", short: "Bundesliga", logo: soccerLogo(10), polyTags: ["bundesliga"], auto: false, autoHours: 24 }),
  L({ code: "fl1", espn: "soccer/fra.1", sport: "soccer", name: "Ligue 1", short: "Ligue 1", logo: soccerLogo(9), polyTags: ["ligue-1"], auto: false, autoHours: 24 }),
  L({ code: "mls", espn: "soccer/usa.1", sport: "soccer", name: "MLS", short: "MLS", logo: soccerLogo(19), polyTags: ["mls"], auto: false, autoHours: 24 }),
  L({ code: "nfl", espn: "football/nfl", sport: "football", name: "NFL", short: "NFL", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png", polyTags: ["nfl"], auto: false, autoHours: 12, totalLine: 44.5, pointsWord: "points" }),
  L({ code: "nba", espn: "basketball/nba", sport: "basketball", name: "NBA", short: "NBA", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nba.png", polyTags: ["nba"], auto: false, autoHours: 12, totalLine: 224.5, pointsWord: "points" }),
  L({ code: "nhl", espn: "hockey/nhl", sport: "hockey", name: "NHL", short: "NHL", logo: "https://a.espncdn.com/i/teamlogos/leagues/500/nhl.png", polyTags: ["nhl"], auto: false, autoHours: 12, totalLine: 6.5, pointsWord: "goals" }),
  L({ code: "cfb", espn: "football/college-football", sport: "football", name: "College Football", short: "NCAAF", logo: "https://a.espncdn.com/redesign/assets/img/icons/NCAASports_Football.png", polyTags: ["cfb"], auto: false, totalLine: 52.5, pointsWord: "points" }),
  L({ code: "cbb", espn: "basketball/mens-college-basketball", sport: "basketball", name: "College Basketball", short: "NCAAB", logo: "https://a.espncdn.com/redesign/assets/img/icons/NCAASports_MensBasketball.png", polyTags: ["cbb"], auto: false, totalLine: 145.5, pointsWord: "points" }),
];

export const SPORT_NAMES: Record<Sport, string> = { soccer: "Football", football: "American football", basketball: "Basketball", hockey: "Ice hockey" };

export const leagueByCode = (code: string) => LEAGUES.find((l) => l.code === code);

/** Legacy bare ids belong to the flagship football leagues. */
export function fixtureId(league: League, espnId: string): string {
  return league.code === "epl" || league.code === "ucl" ? espnId : `${league.code}:${espnId}`;
}

export function parseFixtureId(id: string): { code: string | null; espnId: string } {
  const m = id.match(/^([a-z0-9]+):(\d+)$/);
  return m ? { code: m[1], espnId: m[2] } : { code: null, espnId: id };
}

/** Market kinds a league offers before kick-off. */
export function prematchKinds(l: League): string[] {
  return l.sport === "soccer" ? ["1X2:H", "1X2:D", "1X2:A", "OU25"] : ["ML:H", "ML:A", "TOT"];
}
