import { PublicKey } from "@solana/web3.js";
import * as A from "@/lib/chain/accana";
import * as H from "@/lib/chain/house";
import type { MarketKind } from "@/lib/chain/names";
import { fairPrices } from "@/lib/feeds/fair";
import { leagueByCode } from "@/lib/leagues";
import { CFG } from "@/lib/live/plan";
import { espnFixtures } from "@/lib/live/fixtures";
import { prematchOpensAt } from "@/lib/schedule";
import { server } from "@/lib/server/env";
import { fail, json } from "@/lib/server/http";
import { RelayError } from "@/lib/server/relay";
import { ourMarkets } from "@/lib/server/state";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAILY_CAP = Number(process.env.OPEN_DAILY_CAP ?? 24); // on-demand fixtures per UTC day
const MIN_FREE = 1_500_000_000n; // ring-fence capital for flagship markets, replays and accas
const recent = new Map<string, number[]>();
let inFlight = false; // one opening at a time per instance (budget checks then act)

/**
 * Open markets on a fixture from a league without automatic markets: creates its pre-match
 * markets (football: result + O/U 2.5; other sports: moneyline + total) at Polymarket prices.
 * Budgeted (daily cap, free pool capital) and rate-limited per visitor.
 */
export async function POST(req: Request) {
  let mine = false;
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
    const hits = (recent.get(ip) ?? []).filter((t) => Date.now() - t < 3600_000);
    if (hits.length >= 6) throw new RelayError("You've opened a lot of matches: try again in a bit", 429);
    recent.set(ip, [...hits, Date.now()]); // count the attempt up front (parallel bursts)
    if (inFlight) throw new RelayError("Opening another match: try again in a few seconds", 429);
    const { fixtureId } = await req.json();
    const f = (await espnFixtures(30_000)).find((x) => x.id === String(fixtureId));
    if (!f) throw new RelayError("Match not found");
    const lg = leagueByCode(f.league);
    if (!lg) throw new RelayError("League not covered");
    const now = Math.floor(Date.now() / 1000);
    const ko = Math.floor(new Date(f.kickoff).getTime() / 1000);
    if (f.phase !== "pre" || ko - now < 30 * 60) throw new RelayError("Markets can open up to 30 minutes before the start");
    if (now < prematchOpensAt(f.kickoff)) throw new RelayError("Markets open 48 hours before the start");
    const markets = await ourMarkets(1_000);
    if (markets.some((m) => m.parsed?.eventId === f.id)) return json({ ok: true, already: true });
    const dayStart = Math.floor(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) / 1000);
    const openedToday = new Set(markets.filter((m) => m.startTs >= dayStart && m.parsed?.eventId.includes(":") && !m.parsed.kind.startsWith("LW:")).map((m) => m.parsed!.eventId));
    if (openedToday.size >= DAILY_CAP) throw new RelayError("Today's on-demand markets are used up: flagship leagues are still open", 429);
    const { conn, operator } = server();
    const pool = await A.fetchPool(conn);
    const vault = await H.vaultBalance(conn);
    const owed = BigInt(pool.liability.toString()) + BigInt(pool.pendingDeposits.toString()) + BigInt(pool.claimable.toString()) + BigInt(pool.protocolFees.toString());
    if (vault - owed < MIN_FREE) throw new RelayError("The house is fully committed right now: try again later", 503);

    inFlight = mine = true;
    const fair = await fairPrices(f);
    const seed = ko - now > CFG.topUpHours * 3600 ? CFG.earlySeed : CFG.prematchSeed;
    const bps = (p: number) => Math.round(Math.min(0.97, Math.max(0.03, p)) * 10_000);
    const want: [MarketKind, string, number][] =
      lg.sport === "soccer"
        ? [["1X2:H", f.home.short, fair.home], ["1X2:D", "Draw", fair.draw], ["1X2:A", f.away.short, fair.away], ["OU25", "Over 2.5", fair.over25]]
        : [["ML:H", f.home.short, fair.home], ["ML:A", f.away.short, fair.away], ["TOT", String(fair.totalLine ?? lg.totalLine), fair.over25]];
    const created: string[] = [];
    for (const [kind, label, p] of want) {
      const r = await H.createMarket({ conn, operator }, { eventId: f.id, kind, label, endTs: ko, priceBps: bps(p), seed });
      created.push((r.market as PublicKey).toBase58());
    }
    return json({ ok: true, markets: created, source: fair.source });
  } catch (e) {
    return fail(e);
  } finally {
    if (mine) inFlight = false;
  }
}
