import * as A from "@/lib/chain/accana";
import * as H from "@/lib/chain/house";
import type { MarketKind } from "@/lib/chain/names";
import { parseReplayId, replayFixtureId } from "@/lib/feeds/replay";
import { usReplayAt, usReplayDurationSecs } from "@/lib/feeds/usreplay";
import { LIVE, liveLabel, segmentLifeSecs } from "@/lib/live/inplay";
import { leagueByCode } from "@/lib/leagues";
import { espnFixtures, usReplaySource } from "@/lib/live/fixtures";
import { server } from "@/lib/server/env";
import { fail, json } from "@/lib/server/http";
import { RelayError } from "@/lib/server/relay";
import { ourMarkets } from "@/lib/server/state";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAILY_CAP = Number(process.env.US_REPLAY_DAILY_CAP ?? 16);
const MIN_FREE = 800_000_000n;
const SPEED: Record<string, number> = { nfl: 4, cfb: 4, nba: 3, cbb: 3, nhl: 3 };
const LEAD_SECS = 5; // tip-off in seconds: the in-play market opens straight away

/**
 * Start a replay of a recent finished US game so anyone (judges included) can bet in play at any
 * hour: POST {league: "nfl" | "nba" | "nhl"}. One running replay per league; returns it if one
 * is already on. Picks the closest recent game (most lead changes for the in-play markets).
 */
export async function POST(req: Request) {
  try {
    const { league } = await req.json();
    const lg = leagueByCode(String(league));
    if (!lg || lg.sport === "soccer" || !SPEED[lg.code]) throw new RelayError("Replays cover NFL, NBA and NHL");
    const now = Math.floor(Date.now() / 1000);
    const markets = await ourMarkets(1_000);
    const replays = new Map<string, number>(); // id -> start
    for (const m of markets) {
      const r = m.parsed && parseReplayId(m.parsed.eventId);
      if (r?.league) replays.set(m.parsed!.eventId, r.startUnix);
    }
    // already running (or about to start) for this league?
    for (const m of markets) {
      const id = m.parsed?.eventId ?? "";
      const r = parseReplayId(id);
      if (r?.league === lg.code && !m.resolved) return json({ id, startUnix: r.startUnix, already: true });
    }
    if ([...replays.values()].filter((s) => now - s < 86_400).length >= DAILY_CAP) throw new RelayError("Today's replays are used up: try again tomorrow", 429);
    const { conn, operator } = server();
    const pool = await A.fetchPool(conn);
    const vault = await H.vaultBalance(conn);
    const owed = BigInt(pool.liability.toString()) + BigInt(pool.pendingDeposits.toString()) + BigInt(pool.claimable.toString()) + BigInt(pool.protocolFees.toString());
    if (vault - owed < MIN_FREE) throw new RelayError("The house is fully committed right now: try again later", 503);

    // the liveliest recent games: close finishes first (lead changes), then the most scoring
    // (every score is a suspension to watch), rotating so repeat visits differ
    const closeMargin: Record<string, number> = { football: 8, basketball: 8, hockey: 1 };
    const finished = (await espnFixtures(30_000))
      .filter((f) => f.league === lg.code && f.phase === "FT" && now - new Date(f.kickoff).getTime() / 1000 < 4 * 86_400)
      .sort((a, b) => {
        const close = (f: typeof a) => (Math.abs(f.score.home - f.score.away) <= (closeMargin[f.sport] ?? 8) ? 0 : 1);
        return close(a) - close(b) || b.score.home + b.score.away - (a.score.home + a.score.away);
      })
      .slice(0, 3);
    if (!finished.length) throw new RelayError("No recent finished games to replay");
    const offset = replays.size % finished.length;
    let src = null;
    for (let i = 0; i < finished.length && !src; i++) {
      const s = await usReplaySource(lg.code, finished[(offset + i) % finished.length].espnId);
      if (s && s.points.length > 20) src = s;
    }
    if (!src) throw new RelayError("No replayable game right now");

    const speed = SPEED[lg.code];
    const startUnix = now + LEAD_SECS;
    const id = replayFixtureId({ espnId: src.fixture.espnId, startUnix, speed, league: lg.code });
    const f = src.fixture;
    // The first in-play "To win" market opens now at the pre-game price (pm-AMM markets must run
    // at least ~5 minutes, so there's no pre-match phase); the live loop takes it from there.
    const first = usReplayAt(src, { espnId: f.espnId, startUnix, speed, league: lg.code }, startUnix + 1);
    const kind = `LW:${Math.floor(now / 60)}` as MarketKind;
    const r = await H.createMarket(
      { conn, operator },
      {
        eventId: id,
        kind,
        label: liveLabel({ home: 0, away: 0, period: 1 }),
        endTs: now + Math.max(360, segmentLifeSecs(first, speed)),
        priceBps: Math.round(Math.min(0.97, Math.max(0.03, src.preHome)) * 10_000),
        seed: LIVE.seed,
      },
    );
    const created = [{ kind, market: r.market.toBase58() }];
    return json({ id, startUnix, speed, durationSecs: Math.round(usReplayDurationSecs(src, speed)), game: `${f.away.short} @ ${f.home.short}`, markets: created });
  } catch (e) {
    return fail(e);
  }
}
