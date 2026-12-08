import "server-only";
/**
 * The read-only agent surface, shared by the plain HTTPS routes (/api/agent/*) and the MCP
 * connector (/api/mcp). Everything here is public on-chain or public feed data.
 */
import { PublicKey } from "@solana/web3.js";
import { bestScore } from "../search";
import { RelayError } from "../server/relay";
import { getMe, getState } from "../server/state";
import { agentFixture, agentPicks, filterFixtures, kickoffText, type When } from "./views";

export const WHENS: When[] = ["live", "today", "tomorrow", "upcoming", "all"];

export function walletOf(v: unknown): PublicKey {
  try {
    return new PublicKey(String(v ?? "").trim());
  } catch {
    throw new RelayError("That isn't a Solana wallet address. Copy the prompt again from Accana: My picks, Connect your assistant.");
  }
}

export async function myPicks(wallet: string, base: string) {
  const pk = walletOf(wallet);
  const [me, state] = await Promise.all([getMe(pk), getState()]);
  return agentPicks(me, state, base);
}

export async function findMarkets(opts: { q?: string; when?: string; league?: string; limit?: number; all?: boolean }, base: string) {
  const state = await getState();
  const q = (opts.q ?? "").trim();
  const when = (WHENS as string[]).includes(opts.when ?? "") ? (opts.when as When) : q ? "all" : "upcoming";
  const limit = Math.max(1, Math.min(30, Math.floor(opts.limit ?? 12)));
  const fixtures = filterFixtures(state.fixtures, {
    when,
    league: opts.league,
    now: state.serverTime * 1000,
    withMarkets: !opts.all && !q, // a search should find matches whose markets aren't open yet
    score: q
      ? (f) => bestScore(q, [f.home.name, f.home.short, f.home.abbr, f.away.name, f.away.short, f.away.abbr, f.leagueName, `${f.home.short} v ${f.away.short}`])
      : undefined,
  });
  const out = fixtures.slice(0, limit).map((f) => agentFixture(f, base));
  return {
    asOf: new Date(state.serverTime * 1000).toISOString(),
    query: { q: q || null, when, league: opts.league ?? null },
    count: out.length,
    more: Math.max(0, fixtures.length - out.length),
    summary: out.length
      ? `${out.length} match${out.length === 1 ? "" : "es"}${fixtures.length > out.length ? ` (of ${fixtures.length})` : ""}: ${out
          .slice(0, 4)
          .map((f) => `${f.match}${f.replay ? " replay" : ""} (${f.status === "not started" ? kickoffText(f.kickoff) : f.status})`)
          .join("; ")}.`
      : q
        ? `Nothing matches "${q}" ${when === "all" ? "" : `(${when}) `}right now. Try a team or league name, or when=all.`
        : "No matches with open markets in that window. Try when=all.",
    matches: out,
    note: "Odds are decimal and include the 2% fee. chance is the market's % for that pick. Markets open 48 h before kick-off.",
  };
}

export async function getMatch(id: string, base: string) {
  const state = await getState();
  const f = state.fixtures.find((x) => x.id === id);
  if (!f) throw new RelayError("Match not found. Use find_markets (or /api/agent/markets) to get match ids.", 404);
  const view = agentFixture(f, base);
  return {
    asOf: new Date(state.serverTime * 1000).toISOString(),
    ...view,
    goals: f.goals.map((g) => ({ minute: g.display, team: g.side === "home" ? f.home.short : f.away.short, player: g.player ?? null })),
    venue: f.venue ?? null,
    summary: `${view.match}, ${view.league}: ${view.status}.${view.marketsOpen ? "" : " No markets open yet."}`,
  };
}
