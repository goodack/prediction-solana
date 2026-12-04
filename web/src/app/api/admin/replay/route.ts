import * as H from "@/lib/chain/house";
import { replayFixtureId } from "@/lib/feeds/replay";
import { fairPrices } from "@/lib/feeds/fair";
import { replaySource } from "@/lib/live/fixtures";
import { CFG } from "@/lib/live/plan";
import { server } from "@/lib/server/env";
import { fail, json } from "@/lib/server/http";
import { RelayError } from "@/lib/server/relay";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Schedule a replay of a finished EPL/UCL match: POST {espnId, startsInMin=10, speed=3}
 * (Authorization: Bearer ADMIN_TOKEN). Creates the replay's pre-match markets; the live loop
 * then runs it like a live match (kick-off close, goal windows, suspensions, settlement).
 */
export async function POST(req: Request) {
  try {
    if (!process.env.ADMIN_TOKEN || req.headers.get("authorization") !== `Bearer ${process.env.ADMIN_TOKEN}`) throw new RelayError("unauthorized", 401);
    const b = await req.json();
    const src = await replaySource(String(b.espnId));
    if (!src) throw new RelayError("No finished EPL/UCL match with that id");
    const speed = Math.max(1, Math.min(6, Number(b.speed ?? 3)));
    const startUnix = Math.floor(Date.now() / 1000) + Math.round(Number(b.startsInMin ?? 10) * 60);
    const id = replayFixtureId({ espnId: src.espnId, startUnix, speed });
    const fair = await fairPrices({ ...src, kickoff: src.kickoff });
    const { conn, operator } = server();
    const endTs = startUnix; // pre-match trading ends on-chain at kick-off
    const out = [];
    for (const [kind, label, p] of [["1X2:H", src.home.short, fair.home], ["1X2:D", "Draw", fair.draw], ["1X2:A", src.away.short, fair.away], ["OU25", "Over 2.5", fair.over25]] as const) {
      const r = await H.createMarket({ conn, operator }, { eventId: id, kind, label, endTs, priceBps: Math.round(p * 10_000), seed: CFG.prematchSeed });
      out.push({ kind, market: r.market.toBase58(), sig: r.sig });
    }
    return json({ id, startUnix, speed, markets: out });
  } catch (e) {
    return fail(e);
  }
}
