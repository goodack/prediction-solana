import * as A from "@/lib/chain/accana";
import * as H from "@/lib/chain/house";
import type { MarketKind } from "@/lib/chain/names";
import { lambdaFromOver25, windowProb } from "@/lib/feeds/fair";
import { parseReplayId, replayDurationSecs, replayFixtureId } from "@/lib/feeds/replay";
import type { Fixture } from "@/lib/feeds/types";
import { usReplayAt, usReplayDurationSecs } from "@/lib/feeds/usreplay";
import { LIVE, liveLabel, segmentLifeSecs } from "@/lib/live/inplay";
import { LEAGUES, leagueByCode } from "@/lib/leagues";
import { REPLAY_SPEED } from "@/lib/live/autoreplay";
import { espnFixtures, replaySource, usReplaySource } from "@/lib/live/fixtures";
import { CFG, windowLabel } from "@/lib/live/plan";
import { server } from "@/lib/server/env";
import { fail, json } from "@/lib/server/http";
import { RelayError } from "@/lib/server/relay";
import { ourMarkets } from "@/lib/server/state";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAILY_CAP = Number(process.env.REPLAY_DAILY_CAP ?? 12); // per sport
const MIN_FREE = 800_000_000n;
const SPEED: Record<string, number> = { football: REPLAY_SPEED, nfl: 4, cfb: 4, nba: 3, cbb: 3, nhl: 3 };
const LEAD_SECS = 5; // kick-off in seconds: the first in-play market opens straight away
const FLAGSHIP = LEAGUES.filter((l) => l.auto).map((l) => l.code);

/** Real-time length of a replay, or null if its source can't be loaded. */
async function durationOf(id: string): Promise<number | null> {
  const r = parseReplayId(id);
  if (!r) return null;
  if (!r.league) return replayDurationSecs(r.speed);
  const src = await usReplaySource(r.league, r.espnId);
  return src ? usReplayDurationSecs(src, r.speed) : null;
}

/**
 * Start (or join) a replay of a recent finished game so anyone can bet in play at any hour:
 * POST {league: "football" | "nfl" | "nba" | "nhl"}. One replay per sport at a time, shared by
 * every visitor: if one is in progress it's returned. Picks a close, high-scoring recent game.
 * The first in-play market opens immediately (pm-AMM markets must run ~5 min, so no pre-match).
 */
export async function POST(req: Request) {
  try {
    const { league } = await req.json();
    const code = String(league);
    const football = code === "football" || FLAGSHIP.includes(code);
    const lg = football ? null : leagueByCode(code);
    if (!football && (!lg || lg.sport === "soccer" || !SPEED[lg.code])) throw new RelayError("Replays cover football, NFL, NBA and NHL");
    const family = football ? "football" : lg!.code;
    const now = Math.floor(Date.now() / 1000);
    const markets = await ourMarkets(1_000);

    // this sport's replays (football replays carry no league in their id)
    const mine = new Map<string, number>(); // id -> start
    for (const m of markets) {
      const r = m.parsed && parseReplayId(m.parsed.eventId);
      if (r && (football ? !r.league : r.league === family)) mine.set(m.parsed!.eventId, r.startUnix);
    }
    // join one that's under way (or starting within 2 min) with at least 2 minutes left
    const running = [...mine.entries()].filter(([, s]) => s <= now + 120).sort((a, b) => b[1] - a[1]);
    for (const [id, start] of running) {
      const dur = await durationOf(id);
      if (dur != null && now < start + dur - 120) return json({ id, startUnix: start, already: true, game: null });
    }
    if ([...mine.values()].filter((s) => now - s < 86_400).length >= DAILY_CAP) throw new RelayError("Today's replays are used up: try again tomorrow", 429);
    const { conn, operator } = server();
    const pool = await A.fetchPool(conn);
    const vault = await H.vaultBalance(conn);
    const owed = BigInt(pool.liability.toString()) + BigInt(pool.pendingDeposits.toString()) + BigInt(pool.claimable.toString()) + BigInt(pool.protocolFees.toString());
    if (vault - owed < MIN_FREE) throw new RelayError("The house is fully committed right now: try again later", 503);

    // the liveliest recent games: close finishes first (lead changes), then the most scoring
    // (every score is a suspension to watch), rotating so repeat visits differ
    const closeMargin: Record<string, number> = { soccer: 1, football: 8, basketball: 8, hockey: 1 };
    const finished = (await espnFixtures(30_000))
      .filter((f) => (football ? FLAGSHIP.includes(f.league) : f.league === family) && f.phase === "FT" && now - new Date(f.kickoff).getTime() / 1000 < 4 * 86_400)
      .sort((a, b) => {
        const close = (f: Fixture) => (Math.abs(f.score.home - f.score.away) <= (closeMargin[f.sport] ?? 8) ? 0 : 1);
        return close(a) - close(b) || b.score.home + b.score.away - (a.score.home + a.score.away);
      })
      .slice(0, 3);
    if (!finished.length) throw new RelayError("No recent finished games to replay");
    const offset = mine.size % finished.length;
    const speed = SPEED[family];
    const startUnix = now + LEAD_SECS;
    const h = { conn, operator };

    if (football) {
      // Football: the first goal window (1'–11') opens now; the live loop runs the rest
      let src: Fixture | null = null;
      for (let i = 0; i < finished.length && !src; i++) src = await replaySource(finished[(offset + i) % finished.length].espnId);
      if (!src) throw new RelayError("No replayable match right now");
      const id = replayFixtureId({ espnId: src.espnId, startUnix, speed });
      const p = windowProb(lambdaFromOver25(0.55), 1, 10);
      const kind = `GW:${Math.floor(now / 60)}` as MarketKind;
      const r = await H.createMarket(h, {
        eventId: id,
        kind,
        label: windowLabel({ start: 1, end: 11, home: 0, away: 0 }),
        endTs: now + Math.max(330, Math.round(((10 + 4) * 60) / speed) + LEAD_SECS),
        priceBps: Math.round(p * 10_000),
        seed: CFG.windowSeed,
      });
      return json({ id, startUnix, speed, durationSecs: Math.round(replayDurationSecs(speed)), game: `${src.home.short} v ${src.away.short}`, markets: [{ kind, market: r.market.toBase58() }] });
    }

    let src = null;
    for (let i = 0; i < finished.length && !src; i++) {
      const s = await usReplaySource(family, finished[(offset + i) % finished.length].espnId);
      if (s && s.points.length > 20) src = s;
    }
    if (!src) throw new RelayError("No replayable game right now");
    const id = replayFixtureId({ espnId: src.fixture.espnId, startUnix, speed, league: family });
    const f = src.fixture;
    // US sports: the first in-play "To win" market opens now at the pre-game price
    const first = usReplayAt(src, { espnId: f.espnId, startUnix, speed, league: family }, startUnix + 1);
    const kind = `LW:${Math.floor(now / 60)}` as MarketKind;
    const r = await H.createMarket(h, {
      eventId: id,
      kind,
      label: liveLabel({ home: 0, away: 0, period: 1 }),
      endTs: now + Math.max(360, segmentLifeSecs(first, speed)),
      priceBps: Math.round(Math.min(0.97, Math.max(0.03, src.preHome)) * 10_000),
      seed: LIVE.seed,
    });
    return json({ id, startUnix, speed, durationSecs: Math.round(usReplayDurationSecs(src, speed)), game: `${f.away.short} @ ${f.home.short}`, markets: [{ kind, market: r.market.toBase58() }] });
  } catch (e) {
    return fail(e);
  }
}
