/**
 * Add test mUSDC to the pool's first-loss reserve (counts immediately, unlike LP deposits that
 * wait for the epoch): claim the devnet faucet into fresh wallets, sweep to the deployer, fund_reserve.
 *   CLUSTER=devnet npx tsx scripts/topup-reserve.ts [--claims 5]
 */
import { Connection, Keypair } from "@solana/web3.js";
import * as A from "../src/lib/chain/accana";
import { send } from "../src/lib/chain/tx";
import { kp, link, log, rpcUrl, transferUsdc, usdc } from "./lib";

const n = Number(process.argv[process.argv.indexOf("--claims") + 1] || 5);
(async () => {
  const url = rpcUrl();
  const conn = new Connection(url, "confirmed");
  const deployer = kp("deployer-NTvf.json");
  let total = 0n;
  for (let i = 0; i < n; i++) {
    const w = Keypair.generate();
    const r = await fetch("https://pm-amm-devnet.vercel.app/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: w.publicKey.toBase58(), role: "player" }) })
      .then((x) => x.json())
      .catch((e) => ({ ok: false, error: String(e) }));
    if (!r.ok) {
      log(`faucet claim ${i + 1}: refused (${JSON.stringify(r).slice(0, 160)})`);
      break;
    }
    let bal = 0;
    for (let k = 0; k < 20 && bal === 0; k++) {
      await new Promise((x) => setTimeout(x, 1500));
      bal = await usdc(conn, w.publicKey);
    }
    if (!bal) {
      log(`faucet claim ${i + 1}: nothing arrived`);
      continue;
    }
    const amt = BigInt(Math.floor(bal * 1e6));
    await transferUsdc(conn, w, deployer.publicKey, amt, deployer);
    total += amt;
    log(`claim ${i + 1}: ${bal} mUSDC → deployer`);
  }
  if (total > 0n) log(`fund_reserve ${Number(total) / 1e6} ${link(await send(conn, [await A.ixFundReserve(conn, deployer.publicKey, total)], [deployer]), url)}`);
  const p = await A.fetchPool(conn);
  log(`reserve now ${p.reserve.toNumber() / 1e6}, equity ${p.lastEquity.toNumber() / 1e6}`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
