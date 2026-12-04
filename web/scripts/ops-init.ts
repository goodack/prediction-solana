/**
 * Bootstrap the Accana pool on devnet (idempotent):
 *   CLUSTER=devnet npx tsx scripts/ops-init.ts
 * - initialise the pool (epoch interval 0 for the bootstrap epoch, then 20 h)
 * - fund the authority PDA (pays pm-AMM market rent) and the operator (fees)
 * - consolidate test mUSDC into the deployer, deposit it as the first LP, run epoch #0
 * - protocol co-invests a first-loss reserve
 */
import { Connection } from "@solana/web3.js";
import * as A from "../src/lib/chain/accana";
import * as P from "../src/lib/chain/pda";
import { send } from "../src/lib/chain/tx";
import { kp, link, log, rpcUrl, transferSol, transferUsdc, usdc } from "./lib";

const U = 1_000_000n;
const url = rpcUrl();
const conn = new Connection(url, "confirmed");
const deployer = kp("deployer-NTvf.json");
const operator = kp("operator.json");
const quoter = kp("quoter.json");
const RESERVE = BigInt(process.env.RESERVE ?? 300) * U;

const cfg = (epochIntervalSecs: number) => ({
  operator: operator.publicKey,
  quoter: quoter.publicKey,
  maxLegs: 5,
  ticketCapBps: 1_000, // 10% of pool capital per acca payout
  totalCapBps: 5_000, // 50% of pool capital across all open accas
  drawdownBps: 2_000, // 20% daily drawdown trips the circuit-breaker
  epochIntervalSecs,
});

async function main() {
  let pool = await A.fetchPool(conn);
  if (!pool) {
    log(`initialize_pool ${link(await send(conn, [await A.ixInitializePool(conn, deployer.publicKey, cfg(0))], [deployer]), url)}`);
    pool = await A.fetchPool(conn);
  }
  // one-off migration for the at-cost valuation fields (no-op once done)
  const info = await conn.getAccountInfo(P.poolPda());
  if (info && info.data.length < 358) {
    log(`migrate_pool (deployed_cost, open_stakes) ${link(await send(conn, [await A.ixMigratePool(conn, deployer.publicKey)], [deployer]), url)}`);
  }
  log(`pool ${P.poolPda().toBase58()} authority ${P.authorityPda().toBase58()} vault ${P.vaultAta().toBase58()}`);

  const authSol = (await conn.getBalance(P.authorityPda())) / 1e9;
  if (authSol < 1) log(`fund authority 1.5 SOL ${link(await transferSol(conn, deployer, P.authorityPda(), 1.5), url)}`);
  const opSol = (await conn.getBalance(operator.publicKey)) / 1e9;
  if (opSol < 0.2) log(`fund operator 0.3 SOL ${link(await transferSol(conn, deployer, operator.publicKey, 0.3), url)}`);

  // consolidate test mUSDC into the deployer (deployer pays the fees)
  for (const n of ["operator.json", "quoter.json", "txodds-devnet-JCTT.json", "pmamm-player-DUH8.json", "acca-test-user.json", "pmamm-builder-YtNY.json"]) {
    const k = kp(n);
    const bal = BigInt(Math.floor((await usdc(conn, k.publicKey)) * 1e6));
    if (bal > 0n) log(`move ${Number(bal) / 1e6} mUSDC ${n} → deployer ${link(await transferUsdc(conn, k, deployer.publicKey, bal, deployer), url)}`);
  }

  pool = await A.fetchPool(conn);
  if (pool.totalShares.isZero() && pool.pendingDeposits.isZero()) {
    const bal = BigInt(Math.floor((await usdc(conn, deployer.publicKey)) * 1e6));
    const dep = bal - RESERVE;
    log(`lp_deposit ${Number(dep) / 1e6} (first LP: the protocol) ${link(await send(conn, [await A.ixLpDeposit(conn, deployer.publicKey, deployer.publicKey, dep)], [deployer]), url)}`);
    log(`fund_reserve ${Number(RESERVE) / 1e6} (protocol first-loss) ${link(await send(conn, [await A.ixFundReserve(conn, deployer.publicKey, RESERVE)], [deployer]), url)}`);
    pool = await A.fetchPool(conn);
  }
  if (pool.totalShares.isZero() && !pool.pendingDeposits.isZero()) {
    const e = BigInt(pool.epoch.toString());
    log(`process_epoch #${e} ${link(await send(conn, [await A.ixProcessEpoch(conn, operator.publicKey, e)], [operator]), url)}`);
    log(`lp_settle ${link(await send(conn, [await A.ixLpSettle(conn, deployer.publicKey, e)], [deployer]), url)}`);
    pool = await A.fetchPool(conn);
  }
  if (pool.epochIntervalSecs.toNumber() !== 21_600) {
    log(`set_config epoch interval 6h (crank window 06:00–08:00 CET) ${link(await send(conn, [await A.ixSetConfig(conn, deployer.publicKey, { ...cfg(21_600), paused: false })], [deployer]), url)}`);
    pool = await A.fetchPool(conn);
  }
  log(`pool: equity ${pool.lastEquity.toNumber() / 1e6} reserve ${pool.reserve.toNumber() / 1e6} shares ${pool.totalShares.toString()} epoch ${pool.epoch.toString()} open_markets ${pool.openMarkets} paused ${pool.paused}`);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error("FAILED:", e?.message ?? e);
  if (e?.logs) console.error(e.logs.slice(-12).join("\n"));
  process.exit(1);
});
