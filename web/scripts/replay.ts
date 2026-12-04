/** Schedule a replay on-chain: CLUSTER=devnet npx tsx scripts/replay.ts <espnId> [startsInMin=6] [speed=3] */
import { Connection } from "@solana/web3.js";
import * as H from "../src/lib/chain/house";
import { fairPrices } from "../src/lib/feeds/fair";
import { replayFixtureId } from "../src/lib/feeds/replay";
import { replaySource } from "../src/lib/live/fixtures";
import { CFG } from "../src/lib/live/plan";
import { kp, link, log, rpcUrl } from "./lib";

(async () => {
  const [espnId, mins = "6", sp = "3"] = process.argv.slice(2);
  const url = rpcUrl();
  const conn = new Connection(url, "confirmed");
  const src = await replaySource(espnId);
  if (!src) throw new Error("no finished EPL/UCL match " + espnId);
  log(`source: ${src.home.name} ${src.score.home}-${src.score.away} ${src.away.name} goals ${src.goals.map((g) => g.display + g.side[0]).join(" ")}`);
  const speed = Number(sp);
  const startUnix = Math.floor(Date.now() / 1000) + Math.round(Number(mins) * 60);
  const id = replayFixtureId({ espnId, startUnix, speed });
  const fair = await fairPrices(src);
  const endTs = startUnix; // pre-match trading ends on-chain at kick-off
  for (const [kind, label, p] of [["1X2:H", src.home.short, fair.home], ["1X2:D", "Draw", fair.draw], ["1X2:A", src.away.short, fair.away], ["OU25", "Over 2.5", fair.over25]] as const) {
    const r = await H.createMarket({ conn, operator: kp("operator.json") }, { eventId: id, kind, label, endTs, priceBps: Math.round(p * 10_000), seed: CFG.prematchSeed });
    log(`${kind} ${r.market.toBase58()} ${link(r.sig, url)}`);
  }
  log(`replay ${id} kicks off ${new Date(startUnix * 1000).toISOString()} at ${speed}x`);
  process.exit(0);
})().catch((e) => { console.error(e.message, e.logs?.slice(-8)); process.exit(1); });
