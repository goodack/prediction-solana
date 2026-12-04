/**
 * Match data for the match centre: line-ups placed in their real formation, a shot map and
 * team stats, from ESPN's summary endpoint. Pitch coordinates are metres on a 105 × 68 pitch,
 * home attacking towards x = 105. Client-safe types; the fetch runs server-side.
 */
export interface PitchPlayer {
  name: string;
  short: string; // surname for the pitch label
  number: string;
  pos: string; // ESPN position abbreviation
  x: number;
  y: number;
  subbedOut: boolean;
}

export interface Shot {
  side: "home" | "away";
  x: number;
  y: number;
  outcome: "goal" | "on" | "off" | "blocked";
  player: string;
  minute: string;
  minuteValue: number; // seconds of match clock (for replay cut-off)
  period: number;
}

export interface StatRow {
  key: string;
  label: string;
  home: string;
  away: string;
  homeNum: number;
  awayNum: number;
}

export interface TeamSheet {
  formation: string;
  starters: PitchPlayer[];
  bench: { name: string; number: string; subbedIn: boolean }[];
}

export interface MatchData {
  sport: string;
  lineups: { home: TeamSheet; away: TeamSheet } | null;
  shots: Shot[];
  stats: StatRow[];
  updated: number;
}

// --------------------------------------------------------------------- formation layout

/** How far up the pitch a position plays (0 keeper … 5 centre-forward). */
export function depthOf(pos: string): number {
  const p = pos.toUpperCase();
  if (p === "G" || p === "GK") return 0;
  if (/^(CD|CB|SW|RB|LB|D)(-|$)/.test(p)) return 1;
  if (/^(RWB|LWB|WB)/.test(p)) return 1.5;
  if (/^(DM|CDM)/.test(p)) return 2;
  if (/^(CM|M|RM|LM)(-|$)/.test(p)) return 3;
  if (/^(AM|CAM)/.test(p)) return 4;
  if (/^(RW|LW|W)(-|$)/.test(p)) return 4.5;
  if (/^(CF|SS)/.test(p)) return 5;
  if (/^(F|ST)(-|$)/.test(p)) return 5.2;
  return 3;
}

/**
 * -1 = right touchline … +1 = left touchline, seen from the player's own goal. Wide roles
 * (RB, LM, RW…) sit on the flank; "-R"/"-L" central roles (CD-R, CM-L) sit inside them.
 */
export function lateralOf(pos: string): number {
  const p = pos.toUpperCase();
  if (/^R(B|M|W|WB)$/.test(p)) return -1;
  if (/^L(B|M|W|WB)$/.test(p)) return 1;
  if (/-R$/.test(p)) return -0.5;
  if (/-L$/.test(p)) return 0.5;
  return 0;
}

interface RawPlayer {
  name: string;
  short: string;
  number: string;
  pos: string;
  place: number;
  subbedOut: boolean;
}

/**
 * Place a starting XI. Rows come from the formation string ("4-2-3-1" → 4, 2, 3, 1); players
 * are sorted by depth (then formation place) and sliced into those rows, then ordered right to
 * left within each row. Coordinates are for the home side (attacking towards x = 105).
 */
export function layoutXI(formation: string, players: RawPlayer[]): { p: RawPlayer; x: number; y: number }[] {
  const gk = players.find((p) => depthOf(p.pos) === 0) ?? players.find((p) => p.place === 1);
  const outfield = players.filter((p) => p !== gk);
  let rows = formation.split("-").map(Number).filter((n) => n > 0);
  if (rows.reduce((a, b) => a + b, 0) !== outfield.length) rows = [];
  const sorted = [...outfield].sort((a, b) => depthOf(a.pos) - depthOf(b.pos) || a.place - b.place);
  const lines: RawPlayer[][] = [];
  if (rows.length) {
    let i = 0;
    for (const n of rows) {
      lines.push(sorted.slice(i, i + n));
      i += n;
    }
  } else {
    // unknown shape: group by depth band
    const bands = new Map<number, RawPlayer[]>();
    for (const p of sorted) {
      const d = Math.round(depthOf(p.pos));
      bands.set(d, [...(bands.get(d) ?? []), p]);
    }
    lines.push(...[...bands.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v));
  }
  const out: { p: RawPlayer; x: number; y: number }[] = [];
  if (gk) out.push({ p: gk, x: 5, y: 34 });
  const k = lines.length;
  lines.forEach((line, li) => {
    const x = k === 1 ? 30 : 15 + (li * 31) / (k - 1); // own half: 15 m … 46 m (labels clear of the halfway line)
    // right flank first; for the home side (attacking +x) the right flank is +y
    const ordered = [...line].sort((a, b) => lateralOf(a.pos) - lateralOf(b.pos) || a.place - b.place);
    ordered.forEach((p, i) => {
      const y = 68 - ((i + 1) * 68) / (ordered.length + 1);
      out.push({ p, x, y });
    });
  });
  return out;
}

// --------------------------------------------------------------------- ESPN parsing

const surname = (n: string) => {
  const parts = n.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(" ") : n;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sheet(t: any, side: "home" | "away"): TeamSheet {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const roster: any[] = t?.roster ?? [];
  const starters: RawPlayer[] = roster
    .filter((p) => p.starter)
    .map((p) => ({
      name: p.athlete?.displayName ?? "",
      short: p.athlete?.lastName ?? surname(p.athlete?.displayName ?? ""),
      number: String(p.jersey ?? ""),
      pos: p.position?.abbreviation ?? "",
      place: Number(p.formationPlace ?? 0),
      subbedOut: !!p.subbedOut,
    }));
  const placed = layoutXI(String(t?.formation ?? ""), starters).map(({ p, x, y }) => ({
    name: p.name,
    short: p.short,
    number: p.number,
    pos: p.pos,
    subbedOut: p.subbedOut,
    // away side mirrored: attacks towards x = 0
    x: side === "home" ? x : 105 - x,
    y: side === "home" ? y : 68 - y,
  }));
  return {
    formation: String(t?.formation ?? ""),
    starters: placed,
    bench: roster.filter((p) => !p.starter).map((p) => ({ name: p.athlete?.displayName ?? "", number: String(p.jersey ?? ""), subbedIn: !!p.subbedIn })),
  };
}

const SHOT_TYPES: Record<string, Shot["outcome"]> = {
  "shot on target": "on",
  "shot off target": "off",
  "shot blocked": "blocked",
  "shot hit woodwork": "off",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseShots(summary: any, homeName: string): Shot[] {
  const out: Shot[] = [];
  for (const c of summary?.commentary ?? []) {
    const p = c.play;
    if (!p || p.fieldPositionX == null) continue;
    const t = String(p.type?.text ?? "").toLowerCase();
    const outcome: Shot["outcome"] | undefined = t.startsWith("goal") || t.includes("penalty - scored") ? "goal" : SHOT_TYPES[t];
    if (!outcome || /own goal/.test(t)) continue;
    const side = p.team?.displayName === homeName ? "home" : "away";
    const fx = (Number(p.fieldPositionX) / 100) * 105;
    const fy = (Number(p.fieldPositionY) / 100) * 68;
    out.push({
      side,
      // ESPN positions are from the shooting team's view (attacking towards 100)
      x: side === "home" ? fx : 105 - fx,
      y: side === "home" ? fy : 68 - fy,
      outcome,
      player: p.participants?.[0]?.athlete?.displayName ?? "",
      minute: p.clock?.displayValue ?? "",
      minuteValue: Number(p.clock?.value ?? 0),
      period: Number(p.period?.number ?? 1),
    });
  }
  return out;
}

const SOCCER_STATS: [string, string][] = [
  ["possessionPct", "Possession"],
  ["totalShots", "Shots"],
  ["shotsOnTarget", "On target"],
  ["wonCorners", "Corners"],
  ["foulsCommitted", "Fouls"],
  ["offsides", "Offsides"],
  ["saves", "Saves"],
  ["yellowCards", "Bookings"],
  ["redCards", "Sendings off"],
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseStats(summary: any, sport: string, homeId: string): StatRow[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const teams: any[] = summary?.boxscore?.teams ?? [];
  const home = teams.find((t) => String(t.team?.id) === homeId) ?? teams[0];
  const away = teams.find((t) => t !== home);
  if (!home || !away) return [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const val = (t: any, key: string) => t.statistics?.find((s: any) => s.name === key || s.label === key);
  const num = (s: string) => Number(String(s).replace(/[^0-9.]/g, "").split(".").slice(0, 2).join(".")) || 0;
  if (sport === "soccer") {
    return SOCCER_STATS.map(([key, label]) => {
      const h = val(home, key)?.displayValue;
      const a = val(away, key)?.displayValue;
      if (h == null || a == null) return null;
      return { key, label, home: key === "possessionPct" ? `${Math.round(num(h))}%` : h, away: key === "possessionPct" ? `${Math.round(num(a))}%` : a, homeNum: num(h), awayNum: num(a) };
    }).filter(Boolean) as StatRow[];
  }
  // other sports: the team stats ESPN lists, skipping derived duplicates
   
  return (home.statistics ?? [])
    .filter((s: any) => s.label && !/team turnovers|technical/i.test(s.label)) // eslint-disable-line @typescript-eslint/no-explicit-any
    .slice(0, 12)
    .map((s: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      const a = val(away, s.name) ?? val(away, s.label);
      const hv = String(s.displayValue ?? "");
      const av = String(a?.displayValue ?? "");
      const pct = /%|pct|percent/i.test(s.label) || /pct|percent/i.test(s.name ?? "");
      // "35-81" → made shots for the bar
      const n = (v: string) => (/^\d+-\d+$/.test(v) ? Number(v.split("-")[0]) : num(v));
      return { key: s.name ?? s.label, label: s.label, home: pct && !hv.includes("%") ? `${hv}%` : hv, away: pct && !av.includes("%") ? `${av}%` : av, homeNum: n(hv), awayNum: n(av) };
    })
    .filter((r: StatRow) => r.away !== "");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseMatchData(summary: any, sport: string, homeName: string, homeId: string): MatchData {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rosters: any[] = summary?.rosters ?? [];
  const rh = rosters.find((r) => r.homeAway === "home" || String(r.team?.id) === homeId);
  const ra = rosters.find((r) => r !== rh);
  const hasXI = sport === "soccer" && rh?.roster?.some((p: { starter?: boolean }) => p.starter) && ra?.roster?.some((p: { starter?: boolean }) => p.starter);
  return {
    sport,
    lineups: hasXI ? { home: sheet(rh, "home"), away: sheet(ra, "away") } : null,
    shots: sport === "soccer" ? parseShots(summary, homeName) : [],
    stats: parseStats(summary, sport, homeId),
    updated: Date.now(),
  };
}
