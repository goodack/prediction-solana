/**
 * End-to-end: Accana program + REAL pm-AMM bytecode.
 *   local fork:  ops/local-validator.sh  then  npx tsx scripts/e2e.ts
 *   devnet:      CLUSTER=devnet npx tsx scripts/e2e.ts   (uses pool already initialised by ops)
 *
 * Covers all three bet types against the community pool:
 *   (a) match-result + over/under singles (burner swaps, sponsor pays fees, 0 SOL burner)
 *   (b) in-play goal window: bet → goal → SUSPEND (100% withdraw, swaps revert) → reopen + reprice
 *   (c) accas: locked odds (per-leg margin), quoter co-sign, 7 guards incl. correlated legs + caps
 * then resolution, pool wind-down, LP epoch (80/10/10) and an LP withdrawal.
 */
import { Keypair, PublicKey } from "@solana/web3.js";
import { Connection } from "@solana/web3.js";
import * as A from "../src/lib/chain/accana";
import * as H from "../src/lib/chain/house";
import * as M from "../src/lib/chain/pmamm";
import * as P from "../src/lib/chain/pda";
import { send } from "../src/lib/chain/tx";
import { MUSDC as MUSDC_ } from "../src/lib/chain/config";
import { priceAcca } from "../src/lib/pricing/acca";
import {
  airdropLocal, chainNow, expectFail, isLocal, kp, link, log, mintLocal, rpcUrl, tokenUi, transferSol, transferUsdc, usdc,
} from "./lib";

const U = 1_000_000n;
const url = rpcUrl();
const conn = new Connection(url, "confirmed");
const local = isLocal(url);
const deployer = kp("deployer-NTvf.json"); // admin + gas sponsor + LP
const operator = kp("operator.json");
const quoter = kp("quoter.json");
const h: H.HouseCtx = { conn, operator };
const RUN = Date.now().toString(36); // unique event ids per run

async function main() {
  log(`RPC ${local ? "local fork" : "devnet"} ${local ? url : ""}`);
  if (local) {
    for (const k of [deployer, operator]) await airdropLocal(conn, k.publicKey, 100);
    await mintLocal(conn, deployer, deployer.publicKey, 100_000n * U);
  }
  const user = Keypair.generate(); // burner: never holds SOL
  await transferUsdc(conn, deployer, user.publicKey, 500n * U);
  log(`burner ${user.publicKey.toBase58()} funded 500 mUSDC, SOL = ${(await conn.getBalance(user.publicKey)) / 1e9}`);

  // ---------------------------------------------------------------- pool
  let pool = await A.fetchPool(conn);
  if (!pool) {
    const sig = await send(conn, [await A.ixInitializePool(conn, deployer.publicKey, {
      operator: operator.publicKey, quoter: quoter.publicKey, maxLegs: 5,
      ticketCapBps: 1_000, totalCapBps: 5_000, drawdownBps: 2_000, epochIntervalSecs: local ? 0 : 3_600,
    })], [deployer]);
    log(`initialize_pool ${link(sig, url)}`);
    pool = await A.fetchPool(conn);
  }
  log(`pool PDA ${P.poolPda().toBase58()} authority ${P.authorityPda().toBase58()} vault ${P.vaultAta().toBase58()}`);
  if ((await conn.getBalance(P.authorityPda())) < 2e9) log(`fund authority SOL ${link(await transferSol(conn, deployer, P.authorityPda(), local ? 5 : 1), url)}`);

  // LP deposit + first epoch
  if (local) {
    log(`lp_deposit 5000 ${link(await send(conn, [await A.ixLpDeposit(conn, deployer.publicKey, deployer.publicKey, 5_000n * U)], [deployer]), url)}`);
    await expectFail("zero lp_deposit", send(conn, [await A.ixLpDeposit(conn, user.publicKey, deployer.publicKey, 0n)], [user, deployer], { feePayer: deployer }), "ZeroStake");
    pool = await A.fetchPool(conn);
    const e0 = BigInt(pool.epoch.toString());
    log(`process_epoch #${e0} ${link(await send(conn, [await A.ixProcessEpoch(conn, operator.publicKey, e0)], [operator]), url)}`);
    log(`lp_settle ${link(await send(conn, [await A.ixLpSettle(conn, deployer.publicKey, e0)], [deployer]), url)}`);
    log(`fund_reserve 200 (protocol first-loss) ${link(await send(conn, [await A.ixFundReserve(conn, deployer.publicKey, 200n * U)], [deployer]), url)}`);
    const lp = await A.fetchLpPosition(conn, deployer.publicKey);
    pool = await A.fetchPool(conn);
    log(`  LP shares ${lp.shares.toString()} | pool equity ${pool.lastEquity.toNumber() / 1e6} reserve ${pool.reserve.toNumber() / 1e6} shares ${pool.totalShares.toString()}`);
  }

  // ---------------------------------------------------------------- markets
  const end = (await chainNow(conn)) + 310;
  const E1 = `t${RUN}a`, E2 = `t${RUN}b`;
  const mk = async (eventId: string, kind: Parameters<typeof H.createMarket>[1]["kind"], label: string, bps: number, seed: bigint) => {
    const r = await H.createMarket(h, { eventId, kind, label, endTs: end, priceBps: bps, seed });
    log(`market ${eventId}|${kind} "${label}" ${r.market.toBase58()} seed ${seed / U} @${bps / 100}% ${link(r.sig, url)}`);
    return r.market;
  };
  const home = await mk(E1, "1X2:H", "Chelsea", 4_500, 300n * U);
  const away = await mk(E1, "1X2:A", "Liverpool", 3_000, 300n * U);
  const over = await mk(E2, "OU25", "Over 2.5", 5_500, 300n * U);
  const win = await mk(E1, `GW:${Math.floor(Date.now() / 60_000)}`, "Goal 20-30'", 2_500, 200n * U);
  pool = await A.fetchPool(conn);
  log(`  open_markets on-chain = ${pool.openMarkets}`);

  // ---------------------------------------------------------------- (a) singles
  const swapAs = async (who: Keypair, market: PublicKey, dir: M.SwapDirection, amount: bigint) =>
    send(conn, [
      ...M.ixOutcomeAtas(deployer.publicKey, who.publicKey, market),
      await M.ixSwap(conn, { signer: who.publicKey, market, direction: dir, amountIn: amount, creator: P.authorityPda() }),
    ], [deployer, who], { feePayer: deployer });
  const p0 = (await M.fetchMarket(conn, home))!.price!;
  log(`(a) single: back Chelsea 20 mUSDC @ ${(1 / p0).toFixed(2)} ${link(await swapAs(user, home, "usdcToYes", 20n * U), url)}`);
  log(`    burner YES ${await tokenUi(conn, P.ata(P.yesMint(home), user.publicKey))} | price ${(p0 * 100).toFixed(1)}% → ${((await M.fetchMarket(conn, home))!.price! * 100).toFixed(1)}% | burner SOL ${await conn.getBalance(user.publicKey)}`);
  log(`(a) single: Over 2.5 10 mUSDC ${link(await swapAs(user, over, "usdcToYes", 10n * U), url)}`);

  // ---------------------------------------------------------------- (c) accas
  const now = await chainNow(conn);
  const fair = async (m: PublicKey) => (await M.fetchMarket(conn, m))!.price!;
  const legs = [
    { market: home.toBase58(), fixtureId: E1, side: 1 as const, fairProb: await fair(home) },
    { market: over.toBase58(), fixtureId: E2, side: 1 as const, fairProb: await fair(over) },
  ];
  const q = priceAcca(legs, { stake: Number(10n * U), owner: user.publicKey.toBase58(), nonce: "1", now });
  const place = (o: Partial<{ legs: { market: PublicKey; side: 1 | 2 }[]; stake: bigint; mult: number; expiry: number; nonce: bigint; quoterKp: Keypair }> = {}) =>
    (async () => send(conn, [await A.ixPlaceAcca(conn, {
      user: user.publicKey, payer: deployer.publicKey, quoter: (o.quoterKp ?? quoter).publicKey, nonce: o.nonce ?? 1n,
      stake: o.stake ?? 10n * U, legs: o.legs ?? [{ market: home, side: 1 }, { market: over, side: 1 }],
      multiplierBps: o.mult ?? q.multiplierBps, quoteExpiry: o.expiry ?? q.expiry,
    })], [deployer, user, o.quoterKp ?? quoter], { feePayer: deployer }))();
  await expectFail("same-match legs (Chelsea win + Liverpool win)", place({ legs: [{ market: home, side: 1 }, { market: away, side: 1 }] }), "CorrelatedLegs");
  await expectFail("expired quote", place({ expiry: now - 5 }), "QuoteExpired");
  await expectFail("quote not co-signed by the quoter", place({ quoterKp: user }), "BadQuoter");
  await expectFail("payout above 10% of pool (ticket cap)", place({ stake: 300n * U }), "ExposureExceeded");
  await expectFail("1-leg acca", place({ legs: [{ market: home, side: 1 }] }), "BadLegCount");
  // untrusted market: same program, but authority = deployer (not our PDA)
  const rogueId = BigInt(Date.now());
  await send(conn, [await M.ixInitializeMarket(conn, { authority: deployer.publicKey, id: rogueId, endTs: end, name: `${E2}x|1X2:H|rogue`, initialPriceBps: 5_000 })], [deployer]);
  await expectFail("leg on a market the house didn't create", place({ legs: [{ market: home, side: 1 }, { market: P.marketPda(rogueId), side: 1 }] }), "UntrustedMarket");
  // market_cpi guards: the operator can't trade pool money into a foreign market, or route it
  // to a token account that isn't the pool's
  const h2 = { conn, operator };
  await expectFail("market_cpi swap into a market the house didn't create", (async () => send(conn, [await A.wrapMarketCpi(conn, operator.publicKey,
    await M.ixSwap(conn, { signer: P.authorityPda(), market: P.marketPda(rogueId), direction: "usdcToYes", amountIn: 1_000_000n, creator: deployer.publicKey }))], [operator]))(), "UntrustedMarket");
  const evil = await M.ixSwap(conn, { signer: P.authorityPda(), market: home, direction: "usdcToYes", amountIn: 1_000_000n, creator: P.authorityPda() });
  evil.keys[6] = { ...evil.keys[6], pubkey: P.ata(MUSDC_, deployer.publicKey) };
  await expectFail("market_cpi routing pool money to a foreign token account", (async () => send(conn, [await A.wrapMarketCpi(conn, operator.publicKey, evil)], [operator]))(), "ForbiddenCpi");
  void h2;
  const accaSig = await place();
  const accaAddr = P.accaPda(user.publicKey, 1n);
  log(`(c) acca placed: Chelsea + Over 2.5, stake 10 @ ${q.offeredDecimal} (fair ${q.fairDecimal}, 5%/leg) → payout ${q.payout / 1e6} ${link(accaSig, url)}`);
  await expectFail("settle before any leg resolves", (async () => send(conn, [await A.ixSettleAcca(conn, accaAddr, user.publicKey, [home, over])], [deployer]))(), "NotSettleable");
  pool = await A.fetchPool(conn);
  log(`    pool liability ${pool.liability.toNumber() / 1e6} open_tickets ${pool.openTickets.toString()}`);

  // epoch while markets and an acca are open (nothing has kicked off): open markets are valued at
  // cost and the acca stake isn't earned yet, so the share price doesn't move on bets alone
  if (local) {
    const pm = await A.fetchPool(conn);
    const em = BigInt(pm.epoch.toString());
    await expectFail("epoch cranked by someone other than the operator", (async () => send(conn, [await A.ixProcessEpoch(conn, deployer.publicKey, em)], [deployer]))(), "Unauthorized");
    log(`process_epoch #${em} with ${pm.openMarkets} open markets + 1 open acca ${link(await send(conn, [await A.ixProcessEpoch(conn, operator.publicKey, em)], [operator]), url)}`);
    const rec = await A.fetchEpoch(conn, em);
    const pnl = rec.pnl.toNumber() / 1e6;
    log(`    deployed at cost ${(await A.fetchPool(conn)).deployedCost.toNumber() / 1e6} | epoch pnl ${pnl.toFixed(3)} (creator fees only) | price ${(Number(BigInt(rec.price.toString())) / 1e12).toFixed(6)}`);
    if (Math.abs(pnl) > 2) throw new Error(`at-cost valuation off: pnl ${pnl}`);
  }

  // ---------------------------------------------------------------- (b) in-play
  log(`(b) in-play: back "goal 20-30'" 15 mUSDC ${link(await swapAs(user, win, "usdcToYes", 15n * U), url)}`);
  log(`    GOAL → suspend window (withdraw 100%) ${link(await H.suspend(h, win), url)}`);
  const ws = await M.fetchMarket(conn, win);
  log(`    window suspended=${ws!.suspended} lZero=${ws!.lZero}`);
  await expectFail("bet on a suspended market", swapAs(user, win, "usdcToYes", 5n * U), "Error");
  // production behaviour after a goal: the next window opens as a fresh market at the new fair price
  const next = await mk(E1, `GW:${Math.floor(Date.now() / 60_000) + 1}`, "Goal 24-34'", 2_200, 200n * U);
  log(`    next window reopened at fair 22%: price ${((await M.fetchMarket(conn, next))!.price! * 100).toFixed(2)}%`);
  // repricer on a live market (bets pushed Chelsea from 45% → ~48%; pull it back to fair)
  const rp = await H.repriceTo(h, home, 0.45);
  log(`    repricer: Chelsea back to fair 45% ${link(rp, url)} → ${((await M.fetchMarket(conn, home))!.price! * 100).toFixed(2)}%`);
  log(`    redeem pool inventory: ${link(await H.redeemInventory(h, win), url)}`);

  // ---------------------------------------------------------------- resolve + settle
  const wait = end - (await chainNow(conn)) + 3;
  log(`waiting ${wait}s for end_ts…`);
  await new Promise((r) => setTimeout(r, wait * 1000));
  const userPre = await usdc(conn, user.publicKey);
  for (const [m, side, label] of [[home, "yes", "Chelsea won"], [over, "yes", "Over 2.5"], [away, "no", "Liverpool lost"], [win, "yes", "goal in window"], [next, "no", "no goal in next window"]] as const) {
    const s = await H.resolveAndWindDown(h, m, side);
    log(`resolve ${label} + pool claim + close_market: ${s.map((x) => link(x, url)).join(" ")}`);
  }
  // user claims singles (YES on Chelsea, Over 2.5, window)
  for (const m of [home, over, win]) {
    const bal = BigInt(Math.round((await tokenUi(conn, P.ata(P.yesMint(m), user.publicKey))) * 1e6));
    if (bal > 0n) await send(conn, [await M.ixClaimWinnings(conn, user.publicKey, m, bal)], [deployer, user], { feePayer: deployer });
  }
  log(`    burner claimed singles: +${((await usdc(conn, user.publicKey)) - userPre).toFixed(3)} mUSDC`);
  const preAcca = await usdc(conn, user.publicKey);
  log(`settle_acca (permissionless) ${link(await send(conn, [await A.ixSettleAcca(conn, accaAddr, user.publicKey, [home, over])], [deployer]), url)}`);
  log(`    acca WON: +${((await usdc(conn, user.publicKey)) - preAcca).toFixed(2)} mUSDC (expected ${q.payout / 1e6})`);
  await expectFail("double settle", (async () => send(conn, [await A.ixSettleAcca(conn, accaAddr, user.publicKey, [home, over])], [deployer]))(), "AlreadySettled");

  // ---------------------------------------------------------------- epoch
  pool = await A.fetchPool(conn);
  log(`pool before epoch: open_markets ${pool.openMarkets} liability ${pool.liability.toString()} vault ${(Number(await H.vaultBalance(conn)) / 1e6).toFixed(3)}`);
  if (local) {
    const e1 = BigInt(pool.epoch.toString());
    // LP queues a 1000-share withdrawal in the same epoch
    log(`lp_withdraw 1000 shares ${link(await send(conn, [await A.ixLpWithdraw(conn, deployer.publicKey, 1_000n * U)], [deployer]), url)}`);
    log(`process_epoch #${e1} ${link(await send(conn, [await A.ixProcessEpoch(conn, operator.publicKey, e1)], [operator]), url)}`);
    const rec = await A.fetchEpoch(conn, e1);
    pool = await A.fetchPool(conn);
    log(`    epoch pnl ${(rec.pnl.toNumber() / 1e6).toFixed(3)} price ${(Number(BigInt(rec.price.toString())) / 1e12).toFixed(6)} reserve ${pool.reserve.toNumber() / 1e6} protocol ${pool.protocolFees.toNumber() / 1e6} equity ${pool.lastEquity.toNumber() / 1e6} paused=${pool.paused}`);
    const pre = await usdc(conn, deployer.publicKey);
    await send(conn, [await A.ixLpSettle(conn, deployer.publicKey, e1), await A.ixLpClaim(conn, deployer.publicKey)], [deployer]);
    log(`    LP withdrew 1000 shares → +${((await usdc(conn, deployer.publicKey)) - pre).toFixed(3)} mUSDC`);
    pool = await A.fetchPool(conn);
    const vault = Number(await H.vaultBalance(conn));
    const acct = pool.lastEquity.toNumber() + pool.reserve.toNumber() + pool.protocolFees.toNumber() + pool.pendingDeposits.toNumber() + pool.claimable.toNumber();
    if (Math.abs(vault - acct) > 0) throw new Error(`vault ${vault} != accounted ${acct}`);
    log(`    ✓ vault balance == equity + reserve + protocol + pending + claimable (${(vault / 1e6).toFixed(6)})`);
  }
  log("E2E PASSED");
}

main().then(() => process.exit(0)).catch((e) => {
  console.error("E2E FAILED:", e?.message ?? e);
  if (e?.logs) console.error(e.logs.slice(-15).join("\n"));
  process.exit(1);
});
