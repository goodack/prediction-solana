/** Grow the pool account to the program's current layout (run right after an upgrade that adds Pool fields). */
import { Connection } from "@solana/web3.js";
import * as A from "../src/lib/chain/accana";
import * as P from "../src/lib/chain/pda";
import { send } from "../src/lib/chain/tx";
import { kp, link, log, rpcUrl } from "./lib";

(async () => {
  const url = rpcUrl();
  const conn = new Connection(url, "confirmed");
  const deployer = kp("deployer-NTvf.json");
  const before = (await conn.getAccountInfo(P.poolPda()))?.data.length;
  log(`migrate_pool ${link(await send(conn, [await A.ixMigratePool(conn, deployer.publicKey)], [deployer]), url)}`);
  const pool = await A.fetchPool(conn);
  log(`pool ${before} → ${(await conn.getAccountInfo(P.poolPda()))?.data.length} bytes; epoch ${pool.epoch} cashoutSpent ${pool.cashoutSpent}`);
})().then(() => process.exit(0)).catch((e) => {
  console.error(e);
  process.exit(1);
});
