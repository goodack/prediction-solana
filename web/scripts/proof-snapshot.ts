/**
 * Fetch the on-chain history of every settled in-play market in the suspension log's window into
 * src/lib/server/proof-snapshot.json, so /proof never has to (public devnet's history limits make
 * a full fetch take minutes). Settled histories are final; re-run any time to add newer markets,
 * then commit and deploy. Paced well under public devnet's limits, so it takes a while.
 *
 *   npx tsx scripts/proof-snapshot.ts            (HISTORY_RPC_URL overrides public devnet)
 */
import fs from "fs";
import path from "path";
import { fetchMarketTxs, historyConnection, historyFinal, inProofScope, isRateLimited, LOOKBACK_SECS, Pacer, HISTORY_CALLS_PER_SEC, type MarketTxs } from "../src/lib/chain/history";
import { fetchMarketsByAuthority } from "../src/lib/chain/pmamm";
import * as P from "../src/lib/chain/pda";
import { log } from "./lib";

const FILE = path.join(__dirname, "../src/lib/server/proof-snapshot.json");
type Entry = MarketTxs & { startTs: number };

(async () => {
  const conn = historyConnection();
  const now = Math.floor(Date.now() / 1000);
  const prev = JSON.parse(fs.readFileSync(FILE, "utf8")) as { markets: Record<string, Entry> };
  // keep a day past the window so a snapshot stays useful for a while after it's made
  const markets: Record<string, Entry> = Object.fromEntries(Object.entries(prev.markets).filter(([, e]) => now - e.startTs < LOOKBACK_SECS + 86_400));
  const all = await fetchMarketsByAuthority(conn, P.authorityPda());
  const todo = all.filter((m) => m.resolved && inProofScope(m, now) && !markets[m.address]);
  log(`${all.length} markets; ${Object.keys(markets).length} in snapshot; fetching ${todo.length}`);
  const pacer = new Pacer(HISTORY_CALLS_PER_SEC);
  const save = () => fs.writeFileSync(FILE, JSON.stringify({ generatedAt: Math.floor(Date.now() / 1000), markets }) + "\n");
  for (let i = 0; i < todo.length; i++) {
    const m = todo[i];
    for (let attempt = 0; ; attempt++) {
      try {
        const t = await fetchMarketTxs(conn, m.address, pacer);
        if (historyFinal(m, t)) markets[m.address] = { ...t, startTs: m.startTs };
        break;
      } catch (e) {
        if (!isRateLimited(e) || attempt >= 8) {
          log(`skip ${m.address}: ${(e as Error).message?.slice(0, 120)}`);
          break;
        }
        pacer.backoff(5_000 * (attempt + 1));
      }
    }
    if (i % 10 === 9 || i === todo.length - 1) {
      save();
      log(`${i + 1}/${todo.length}`);
    }
  }
  save();
  log(`done: ${Object.keys(markets).length} markets in snapshot`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
