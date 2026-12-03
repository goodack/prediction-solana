/** Run live-loop ticks from this machine: CLUSTER=devnet npx tsx scripts/tick.ts [--dry] [--loop SECS] */
import { Connection } from "@solana/web3.js";
import { runLoop, tick } from "../src/lib/live/tick";
import { kp, log, rpcUrl } from "./lib";

const dry = process.argv.includes("--dry");
const loopIdx = process.argv.indexOf("--loop");
const conn = new Connection(rpcUrl(), "confirmed");
const ctx = { conn, operator: kp("operator.json"), sponsor: kp("sponsor.json"), log: (m: string) => log(m), dryRun: dry, forceCrank: true };

(async () => {
  if (loopIdx > 0) {
    const r = await runLoop({ ...ctx, forceCrank: false }, Number(process.argv[loopIdx + 1]) * 1000);
    log(`loop done: ${r.ticks} ticks, errors: ${JSON.stringify(r.errors)}`);
  } else {
    const r = await tick(ctx);
    for (const a of r.actions) log(JSON.stringify(a, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
    log(`${r.actions.length} actions, ${r.errors.length} errors ${r.errors.join(" | ")}`);
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
