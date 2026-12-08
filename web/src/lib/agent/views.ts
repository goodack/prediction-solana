/**
 * Read-only views for personal AI assistants (Level 1 of docs/AGENT-CONNECT.md).
 *
 * Pure and client-safe: they reshape /api/state and /api/me data into compact, self-explaining
 * JSON with plain-language names ("Chelsea to win", "Goal 30'–40'") and a one-line `summary`
 * an assistant can read out as-is. Nothing here can sign or move money.
 */
import { leagueByCode } from "../leagues";
import type { AccaView, FixtureView, MarketStatus, MarketView, MeView, PositionView, StateView } from "../state-types";

const FEE = 0.02;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (p: number) => Math.round(p * 100);
const fmt = (n: number) => n.toFixed(2);

/** Decimal odds as the app shows them (fee-adjusted). */
export function oddsOf(p: number | null): number | null {
  if (p == null || p <= 0) return null;
  return r2(Math.max(1.01, (1 - FEE) / p));
}

/** "Sat 12 Dec, 17:30 UTC": unambiguous for an assistant in any timezone. */
export function kickoffText(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return `${day}, ${iso.slice(11, 16)} UTC`;
}

export const isLivePhase = (f: Pick<FixtureView, "phase">) => f.phase === "1H" || f.phase === "2H" || f.phase === "HT" || f.phase === "live";

export function matchName(f: Pick<FixtureView, "home" | "away">): string {
  return `${f.home.short} v ${f.away.short}`;
}

function windowRange(m: Pick<MarketView, "window">): string {
  if (!m.window) return "";
  const end = m.window.end === 45 || m.window.end === 90 ? `${m.window.end}'+` : `${m.window.end}'`;
  return `${m.window.start}'–${end}`;
}

/** What the pick is, in words a fan would use. */
export function pickName(f: FixtureView | undefined, kind: string | undefined, side: "yes" | "no", m?: MarketView): string {
  const home = f?.home.short ?? "Home";
  const away = f?.away.short ?? "Away";
  if (kind === "1X2:H" || kind === "ML:H") return `${home} to win`;
  if (kind === "1X2:A" || kind === "ML:A") return `${away} to win`;
  if (kind === "1X2:D") return "Draw";
  if (kind === "OU25") return side === "yes" ? "Over 2.5 goals" : "Under 2.5 goals";
  if (kind === "TOT") return `${side === "yes" ? "Over" : "Under"} ${m?.label ?? ""}`.trim();
  if (kind?.startsWith("LW:")) return `${side === "yes" ? home : away} to win (backed in play${m?.live ? ` at ${m.live.home}-${m.live.away}` : ""})`;
  if (kind?.startsWith("GW:") && m) return `${side === "yes" ? "Goal" : "No goal"} ${windowRange(m)}`;
  return m?.label ?? kind ?? "Pick";
}

export function marketName(kind: string): string {
  if (kind.startsWith("1X2")) return "Match result";
  if (kind.startsWith("ML")) return "Moneyline (who wins)";
  if (kind === "TOT") return "Total points";
  if (kind === "OU25") return "Total goals";
  if (kind.startsWith("LW:")) return "To win, in play";
  if (kind.startsWith("GW:")) return "Goal window, in play";
  return kind;
}

/** Where the match is, in one short phrase. */
export function matchStatus(f: FixtureView): string {
  const score = `${f.home.short} ${f.score.home}-${f.score.away} ${f.away.short}`;
  if (f.phase === "pre") return "not started";
  if (f.phase === "postponed") return "postponed";
  if (f.phase === "HT") return `half-time, ${score}`;
  if (f.phase === "FT") return `finished, ${score}`;
  if (f.phase === "live") return `live${f.detail ? ` (${f.detail})` : ""}, ${score}`;
  return `live ${f.clock || `${f.minute}'`}, ${score}`;
}

/** "Arsenal 1-1 Spurs (63')" */
function liveLine(f: FixtureView): string {
  const when = f.phase === "HT" ? "half-time" : f.phase === "live" ? f.detail || "live" : f.clock || `${f.minute}'`;
  return `${f.home.short} ${f.score.home}-${f.score.away} ${f.away.short} (${when})`;
}

export interface AgentMatch {
  id: string;
  match: string;
  league: string;
  kickoff: string; // ISO, UTC
  status: string;
  live: boolean;
  score: { home: number; away: number } | null;
  replay?: true;
  url: string;
}

export function agentMatch(f: FixtureView, base: string): AgentMatch {
  return {
    id: f.id,
    match: matchName(f),
    league: f.leagueName,
    kickoff: f.kickoff,
    status: matchStatus(f),
    live: isLivePhase(f),
    score: f.phase === "pre" ? null : f.score,
    ...(f.replay ? { replay: true as const } : {}),
    url: `${base}/#m=${encodeURIComponent(f.id)}`,
  };
}

// ---------------------------------------------------------------- my picks

export interface AgentSingle {
  type: "single";
  pick: string;
  market: string;
  match: AgentMatch | null;
  /** Paid out if the pick wins (mUSDC). */
  pays: number;
  /** What the pick would sell for at the current price (mUSDC); null when trading is paused. */
  worthNow: number | null;
  /** The market's current chance of this pick winning, 0–100. */
  chance: number | null;
  state: "open" | "paused" | "won, ready to collect" | "lost" | "closed";
}

export interface AgentAcca {
  type: "acca";
  name: string;
  stake: number;
  odds: number;
  returns: number;
  state: "open" | "won" | "lost";
  /** Won accas pay straight to the wallet: nothing to collect. */
  paid?: "paid to the wallet automatically";
  placedAt: string;
  legs: { pick: string; match: string; result: "won" | "lost" | "to play"; now: string | null }[];
  /** e.g. "2 of 4 legs won, 2 to play" */
  progress: string;
}

export interface AgentPicks {
  wallet: string;
  asOf: string;
  summary: string;
  balance: number; // mUSDC in the wallet
  readyToCollect: AgentSingle[];
  open: (AgentSingle | AgentAcca)[];
  settled: (AgentSingle | AgentAcca)[];
  /** Coming up for matches with open picks, soonest first: worth a check-in. */
  nextEvents: { at: string; what: string }[];
  links: { app: string; myPicks: string; onChain: string };
  note: string;
}


function singleState(p: PositionView): AgentSingle["state"] {
  if (p.won === true) return "won, ready to collect";
  if (p.won === false) return "lost";
  if (p.status === "suspended") return "paused";
  if (p.status === "open") return "open";
  return "closed";
}

function single(p: PositionView, byId: Map<string, FixtureView>, base: string): AgentSingle {
  const f = byId.get(p.fixtureId);
  const m = f?.markets.find((x) => x.address === p.market);
  return {
    type: "single",
    pick: pickName(f, p.kind, p.side, m),
    market: marketName(p.kind),
    match: f ? agentMatch(f, base) : null,
    pays: r2(p.shares),
    worthNow: p.won === null && p.price != null ? r2(p.shares * p.price) : null,
    chance: p.won === null && p.price != null ? pct(p.price) : null,
    state: singleState(p),
  };
}

function acca(a: AccaView, byId: Map<string, FixtureView>): AgentAcca {
  const legs = a.legs.map((l) => {
    const f = l.fixtureId ? byId.get(l.fixtureId) : undefined;
    const m = f?.markets.find((x) => x.address === l.market);
    return {
      pick: pickName(f, l.kind, l.side === 1 ? "yes" : "no", m),
      match: f ? matchName(f) : "Match",
      result: (l.result === "pending" || !l.result ? "to play" : l.result) as "won" | "lost" | "to play",
      now: f && l.result === "pending" ? matchStatus(f) : null,
    };
  });
  const won = legs.filter((l) => l.result === "won").length;
  const lost = legs.filter((l) => l.result === "lost").length;
  const toPlay = legs.length - won - lost;
  const parts = [`${won} of ${legs.length} legs won`];
  if (lost) parts.push(`${lost} lost`);
  if (toPlay) parts.push(`${toPlay} to play`);
  return {
    type: "acca",
    name: `${legs.length}-leg acca`, // as My picks names it
    stake: r2(a.stake),
    odds: r2(a.odds),
    returns: r2(a.payout),
    state: a.status,
    ...(a.status === "won" ? { paid: "paid to the wallet automatically" as const } : {}),
    placedAt: new Date(a.placedTs * 1000).toISOString(),
    legs,
    progress: parts.join(", "),
  };
}

export function agentPicks(me: MeView, state: StateView, base: string): AgentPicks {
  const byId = new Map(state.fixtures.map((f) => [f.id, f]));
  const singles = me.positions.map((p) => single(p, byId, base));
  const accas = me.accas.map((a) => acca(a, byId));
  const readyToCollect = singles.filter((s) => s.state === "won, ready to collect");
  const openSingles = singles.filter((s) => s.state === "open" || s.state === "paused" || s.state === "closed");
  const openAccas = accas.filter((a) => a.state === "open");
  const settled = [...accas.filter((a) => a.state !== "open"), ...singles.filter((s) => s.state === "lost")].slice(0, 12);

  // fixtures with something riding on them
  const ids = new Set<string>();
  for (const p of me.positions) if (p.won === null && p.fixtureId) ids.add(p.fixtureId);
  for (const a of me.accas) if (a.status === "open") for (const l of a.legs) if (l.result === "pending" && l.fixtureId) ids.add(l.fixtureId);
  const riding = [...ids].map((id) => byId.get(id)).filter((f): f is FixtureView => !!f);
  const nextEvents = riding
    .filter((f) => f.phase === "pre")
    .map((f) => ({ at: f.kickoff, what: `${matchName(f)} kicks off` }))
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(0, 8);

  return {
    wallet: me.wallet,
    asOf: new Date(state.serverTime * 1000).toISOString(),
    summary: picksSummary({
      readyToCollect,
      openSingles,
      openAccas,
      live: riding.filter(isLivePhase),
      next: nextEvents[0],
      balance: me.usdc,
      last: accas.find((a) => a.state !== "open"),
      record: { won: accas.filter((a) => a.state === "won").length, lost: accas.filter((a) => a.state === "lost").length },
    }),
    balance: r2(me.usdc),
    readyToCollect,
    open: [...openAccas, ...openSingles],
    settled,
    nextEvents,
    links: { app: base, myPicks: `${base}/#bets`, onChain: `https://solscan.io/account/${me.wallet}?cluster=devnet` },
    note: "Devnet test money (mUSDC). Read-only: this data can't place picks or move funds.",
  };
}

function picksSummary(x: {
  readyToCollect: AgentSingle[];
  openSingles: AgentSingle[];
  openAccas: AgentAcca[];
  live: FixtureView[];
  next?: { at: string; what: string };
  balance: number;
  last?: AgentAcca;
  record?: { won: number; lost: number };
}): string {
  const out: string[] = [];
  const nOpen = x.openSingles.length + x.openAccas.length;
  if (nOpen === 0 && x.readyToCollect.length === 0) {
    const last = x.last ? ` Last acca: ${x.last.name} ${x.last.state}${x.last.state === "won" ? `, paid ${fmt(x.last.returns)} mUSDC` : ` (${x.last.progress})`}.` : "";
    const n = (x.record?.won ?? 0) + (x.record?.lost ?? 0);
    const record = n > 1 ? ` Settled accas so far: ${x.record!.won} won, ${x.record!.lost} lost.` : "";
    return `No open picks. ${fmt(x.balance)} mUSDC in the wallet.${last}${record}`;
  }
  if (nOpen > 0) {
    const worth = x.openSingles.reduce((s, p) => s + (p.worthNow ?? 0), 0);
    const pays = x.openSingles.reduce((s, p) => s + p.pays, 0) + x.openAccas.reduce((s, a) => s + a.returns, 0);
    out.push(`${nOpen} open pick${nOpen === 1 ? "" : "s"} paying up to ${fmt(pays)} mUSDC${worth > 0 ? ` (singles worth ${fmt(worth)} now)` : ""}.`);
  }
  for (const a of x.openAccas.slice(0, 2)) out.push(`${a.name} at ${a.odds.toFixed(2)}: ${a.progress}.`);
  if (x.live.length) out.push(`Live now: ${x.live.slice(0, 3).map(liveLine).join("; ")}.`);
  if (x.readyToCollect.length) {
    const sum = x.readyToCollect.reduce((s, p) => s + p.pays, 0);
    out.push(`${x.readyToCollect.length} win${x.readyToCollect.length === 1 ? "" : "s"} ready to collect (${fmt(sum)} mUSDC) in My picks.`);
  }
  if (x.next && !x.live.length) out.push(`Next: ${x.next.what} ${kickoffText(x.next.at)}.`);
  return out.join(" ");
}

// ---------------------------------------------------------------- markets

export interface AgentPrice {
  pick: string;
  odds: number | null;
  chance: number | null;
  state: "open" | "paused" | "closed" | "settled";
}

export interface AgentMarket {
  market: string;
  prices: AgentPrice[];
}

export interface AgentFixture extends AgentMatch {
  marketsOpen: boolean;
  /** Not open yet: when they open (ISO; flagship leagues open 48 h before kick-off), or "on request" (Open markets in the app). */
  marketsOpenFrom?: string;
  markets: AgentMarket[];
}

const STATE: Record<MarketStatus, AgentPrice["state"]> = { open: "open", suspended: "paused", closed: "closed", settled: "settled" };

function price(f: FixtureView, m: MarketView, side: "yes" | "no", pick?: string): AgentPrice {
  const p = m.price == null ? null : side === "yes" ? m.price : 1 - m.price;
  const open = m.status === "open" && p != null;
  return { pick: pick ?? pickName(f, m.kind, side, m), odds: open ? oddsOf(p) : null, chance: open ? pct(p!) : null, state: STATE[m.status] };
}

/** Markets for one fixture, grouped as the app shows them. In-play markets: only the current one. */
export function agentMarkets(f: FixtureView): AgentMarket[] {
  const by = (k: string) => f.markets.find((m) => m.kind === k);
  const out: AgentMarket[] = [];
  const h = by("1X2:H"), d = by("1X2:D"), a = by("1X2:A");
  if (h || d || a) out.push({ market: "Match result", prices: [h && price(f, h, "yes"), d && price(f, d, "yes"), a && price(f, a, "yes")].filter((x): x is AgentPrice => !!x) });
  const mh = by("ML:H"), ma = by("ML:A");
  if (mh || ma) out.push({ market: "Moneyline (who wins)", prices: [mh && price(f, mh, "yes"), ma && price(f, ma, "yes")].filter((x): x is AgentPrice => !!x) });
  const ou = by("OU25");
  if (ou) out.push({ market: "Total goals", prices: [price(f, ou, "yes"), price(f, ou, "no")] });
  const tot = by("TOT");
  if (tot) out.push({ market: `Total points (${tot.label})`, prices: [price(f, tot, "yes"), price(f, tot, "no")] });
  const live = (prefix: string) =>
    f.markets
      .filter((m) => m.kind.startsWith(prefix) && (m.status === "open" || m.status === "suspended"))
      .sort((x, y) => Number(y.kind.slice(3)) - Number(x.kind.slice(3)))[0];
  const gw = live("GW:");
  if (gw) out.push({ market: `Goal window ${windowRange(gw)} (in play)`, prices: [price(f, gw, "yes"), price(f, gw, "no")] });
  const lw = live("LW:");
  if (lw) out.push({ market: "To win (in play)", prices: [price(f, lw, "yes", `${f.home.short} to win`), price(f, lw, "no", `${f.away.short} to win`)] });
  return out;
}

export function agentFixture(f: FixtureView, base: string): AgentFixture {
  const markets = agentMarkets(f);
  const marketsOpen = markets.some((m) => m.prices.some((p) => p.state === "open" || p.state === "paused"));
  const later =
    !marketsOpen && f.phase === "pre" && f.markets.length === 0
      ? { marketsOpenFrom: leagueByCode(f.league)?.auto ? new Date(Date.parse(f.kickoff) - 48 * 3600_000).toISOString() : "on request" }
      : {};
  return { ...agentMatch(f, base), marketsOpen, ...later, markets };
}

export type When = "live" | "today" | "tomorrow" | "upcoming" | "all";

/** Fixtures by search text / league / time window, best first (live, then soonest kick-off). */
export function filterFixtures(
  fixtures: FixtureView[],
  opts: { when?: When; league?: string; score?: (f: FixtureView) => number; now: number; withMarkets?: boolean },
): FixtureView[] {
  const day = (t: number) => Math.floor(t / 86_400_000);
  const today = day(opts.now);
  const league = opts.league?.toLowerCase();
  const rank = (f: FixtureView) => (isLivePhase(f) ? 0 : f.phase === "pre" ? 1 : 2);
  return fixtures
    .filter((f) => {
      const ko = Date.parse(f.kickoff);
      switch (opts.when ?? "upcoming") {
        case "live":
          return isLivePhase(f);
        case "today":
          return day(ko) === today && f.phase !== "postponed";
        case "tomorrow":
          return day(ko) === today + 1;
        case "upcoming":
          return isLivePhase(f) || f.phase === "pre";
        default:
          return true;
      }
    })
    .filter((f) => !league || f.league === league || f.leagueName.toLowerCase().includes(league))
    .filter((f) => !opts.withMarkets || f.markets.length > 0)
    .map((f) => ({ f, s: opts.score ? opts.score(f) : 1 }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || rank(a.f) - rank(b.f) || a.f.kickoff.localeCompare(b.f.kickoff))
    .map((x) => x.f);
}
