/**
 * End-to-end: Accana program + REAL pm-AMM bytecode.
 *   local fork:  ops/local-validator.sh  then  npx tsx scripts/e2e.ts
 *   devnet:      CLUSTER=devnet npx tsx scripts/e2e.ts   (uses pool already initialised by ops)
 *
 * Covers all three bet types against the community pool:
 *   (a) match-result + over/under singles (burner swaps, sponsor pays fees, 0 SOL burner)
 *   (b) in-play goal window: bet → goal → SUSPEND (100% withdraw, swaps revert) → reopen + reprice
 *   (c) accas: locked odds (per-leg margin), quoter co-sign, 7 guards incl. correlated legs + caps
 *   (d) cash out: a single sold back to the AMM before kick-off; accas bought back by the pool
 *       (before kick-off, and in play with a leg already won; refused once a leg has lost); a
 *       match-result single bought back by the pool in play (shares claimed in the wind-down)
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
import { accaCashOut, singleCashOut } from "../src/lib/pricing/cashout";
import { estimateSell } from "../src/lib/client/odds";
import type { MarketView } from "../src/lib/state-types";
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
  const end = (await chainNow(conn)) + 340;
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
  await expectFail("ticket with no legs", place({ legs: [] }), "BadLegCount");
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
  // three more tickets for the cash-out scenarios (5 each)
  const q5 = priceAcca(legs, { stake: Number(5n * U), owner: user.publicKey.toBase58(), nonce: "2", now });
  for (const n of [2n, 3n, 5n]) await place({ nonce: n, stake: 5n * U, mult: q5.multiplierBps, expiry: q5.expiry });
  // a locked-odds single (1-leg ticket), as the liquidity router books Polymarket-priced singles
  const singleMult = Math.floor((0.98 / legs[1].fairProb) * 100) * 100;
  log(`    locked-odds single on Over 2.5 @ ${singleMult / 1e4} ${link(await place({ nonce: 6n, stake: 4n * U, mult: singleMult, expiry: q5.expiry, legs: [{ market: over, side: 1 }] }), url)}`);
  const legsAway = [{ market: away.toBase58(), fixtureId: E1, side: 1 as const, fairProb: await fair(away) }, legs[1]];
  const q4 = priceAcca(legsAway, { stake: Number(5n * U), owner: user.publicKey.toBase58(), nonce: "4", now });
  await place({ nonce: 4n, stake: 5n * U, mult: q4.multiplierBps, expiry: q4.expiry, legs: [{ market: away, side: 1 }, { market: over, side: 1 }] });
  log(`    + 3 tickets for cash out: Chelsea + Over ×2 @ ${q5.offeredDecimal}, Liverpool + Over @ ${q4.offeredDecimal}`);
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

  // ---------------------------------------------------------------- (d) cash out before kick-off
  const cashAcca = (nonce: bigint, value: bigint, legsM: PublicKey[], o: Partial<{ quoterKp: Keypair; expiry: number; owner: Keypair }> = {}) =>
    (async () => {
      const owner = o.owner ?? user;
      return send(conn, [await A.ixCashOutAcca(conn, {
        owner: owner.publicKey, quoter: (o.quoterKp ?? quoter).publicKey, acca: P.accaPda(user.publicKey, nonce), legs: legsM, value,
        quoteExpiry: o.expiry ?? (await chainNow(conn)) + 20,
      })], [deployer, owner, o.quoterKp ?? quoter], { feePayer: deployer });
    })();
  {
    // a single sold back to the AMM: estimate (the app's figure) vs what actually arrives
    await swapAs(user, away, "usdcToYes", 5n * U);
    const yesAway = BigInt(Math.round((await tokenUi(conn, P.ata(P.yesMint(away), user.publicKey))) * 1e6));
    const mA = (await M.fetchMarket(conn, away))!;
    const view = { amm: { x: mA.reserveYes, y: mA.reserveNo, lEff: mA.lZero * Math.sqrt(Math.max(mA.endTs - mA.lastAccrualTs, 1)) } } as MarketView;
    const est = estimateSell(view, "yes", Number(yesAway) / 1e6);
    const pre = await usdc(conn, user.publicKey);
    const sig = await send(conn, [await M.ixSwap(conn, { signer: user.publicKey, market: away, direction: "yesToUsdc", amountIn: yesAway, minOut: BigInt(Math.floor(est * 0.97 * 1e6)), creator: P.authorityPda() })], [deployer, user], { feePayer: deployer });
    const got = (await usdc(conn, user.publicKey)) - pre;
    log(`(d) single cash out (AMM sale): 5 on Liverpool → ${Number(yesAway) / 1e6} shares → sold for ${got.toFixed(3)} (app estimate ${est.toFixed(3)}) ${link(sig, url)}`);
    if (Math.abs(got - est) / est > 0.03) throw new Error(`sell estimate off: ${est} vs ${got}`);

    // acca bought back by the pool before kick-off
    const acc2 = await A.fetchAllAccas(conn).then((xs) => xs.find((x: { publicKey: PublicKey }) => x.publicKey.equals(P.accaPda(user.publicKey, 2n))));
    const payout2 = acc2.account.payout.toNumber();
    const co = accaCashOut(payout2, [{ state: "open", prob: await fair(home), inPlay: false }, { state: "open", prob: await fair(over), inPlay: false }]);
    if (!co.ok) throw new Error("cash-out pricing refused");
    const v = BigInt(co.value);
    await expectFail("cash out not co-signed by the quoter", cashAcca(2n, v, [home, over], { quoterKp: user }), "BadQuoter");
    await expectFail("cash out on an expired quote", cashAcca(2n, v, [home, over], { expiry: (await chainNow(conn)) - 5 }), "QuoteExpired");
    await expectFail("cash out for the full payout or more", cashAcca(2n, BigInt(payout2), [home, over]), "BadCashOut");
    await expectFail("cash out of someone else's ticket", cashAcca(2n, v, [home, over], { owner: deployer }), "Error");
    await expectFail("cash out with the wrong leg accounts", cashAcca(2n, v, [over, home]), "LegMismatch");
    await expectFail("cash out above the stake before any leg has kicked off", cashAcca(2n, 5n * U + 1n, [home, over]), "BadCashOut");
    const lb = (await A.fetchPool(conn)).liability.toNumber();
    const pre2 = await usdc(conn, user.publicKey);
    const sig2 = await cashAcca(2n, v, [home, over]);
    const got2 = (await usdc(conn, user.publicKey)) - pre2;
    const after = await A.fetchAllAccas(conn).then((xs) => xs.find((x: { publicKey: PublicKey }) => x.publicKey.equals(P.accaPda(user.publicKey, 2n))));
    const la = (await A.fetchPool(conn)).liability.toNumber();
    log(`(d) acca cash out before kick-off: stake 5, returns ${payout2 / 1e6} → paid ${got2.toFixed(2)} (status ${after.account.status}, liability ${lb / 1e6} → ${la / 1e6}) ${link(sig2, url)}`);
    if (Math.round(got2 * 1e6) !== co.value || after.account.status !== 3 || lb - la !== payout2) throw new Error("acca cash out accounting off");
    await expectFail("cash out twice", cashAcca(2n, 1n, [home, over]), "AlreadySettled");
    // the house only buys singles back once the market has stopped trading (the AMM is the exit before)
    const yesH = BigInt(Math.round((await tokenUi(conn, P.ata(P.yesMint(home), user.publicKey))) * 1e6));
    await expectFail("house buy-back while the market still trades", (async () => send(conn, [
      ...M.ixOutcomeAtas(deployer.publicKey, P.authorityPda(), home),
      await A.ixCashOutSingle(conn, { owner: user.publicKey, quoter: quoter.publicKey, market: home, side: "yes", shares: yesH, value: yesH / 2n, quoteExpiry: (await chainNow(conn)) + 20, record: P.recordPda(home) }),
    ], [deployer, user, quoter], { feePayer: deployer }))(), "MarketStillTrading");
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
  // (d) in play: the match markets have stopped trading; the pool buys a single back
  {
    const yesHome = BigInt(Math.round((await tokenUi(conn, P.ata(P.yesMint(home), user.publicKey))) * 1e6));
    const co = singleCashOut(Number(yesHome), 0.62);
    if (!co.ok) throw new Error("single cash-out pricing refused");
    const cashSingle = (o: Partial<{ value: bigint; market: PublicKey; side: "yes" | "no" }> = {}) =>
      (async () => send(conn, [
        ...M.ixOutcomeAtas(deployer.publicKey, P.authorityPda(), home),
        await A.ixCashOutSingle(conn, {
          owner: user.publicKey, quoter: quoter.publicKey, market: o.market ?? home, side: o.side ?? "yes", shares: yesHome,
          value: o.value ?? BigInt(co.value), quoteExpiry: (await chainNow(conn)) + 20, record: P.recordPda(o.market ?? home),
        }),
      ], [deployer, user, quoter], { feePayer: deployer }))();
    await expectFail("house buy-back at face value or more", cashSingle({ value: yesHome }), "BadCashOut");
    const recBefore = (await A.fetchPool(conn)).deployedCost.toNumber();
    const pre = await usdc(conn, user.publicKey);
    const sig = await cashSingle();
    const got = (await usdc(conn, user.publicKey)) - pre;
    const recAfter = (await A.fetchPool(conn)).deployedCost.toNumber();
    log(`(d) single cash out in play (house buy-back): ${Number(yesHome) / 1e6} Chelsea shares at 62% → paid ${got.toFixed(2)}; house holds ${await tokenUi(conn, P.ata(P.yesMint(home), P.authorityPda()))} | cost basis +${(recAfter - recBefore) / 1e6} ${link(sig, url)}`);
    if (Math.round(got * 1e6) !== co.value || recAfter - recBefore !== co.value) throw new Error("single cash out accounting off");
  }
  const userPre = await usdc(conn, user.publicKey);
  // Chelsea settles first: a ticket with one leg won and one in play can be cashed out; a ticket
  // whose leg has lost can't
  log(`resolve Chelsea won + pool claim (incl. the bought-back shares) + close_market: ${(await H.resolveAndWindDown(h, home, "yes")).map((x) => link(x, url)).join(" ")}`);
  {
    const acc3 = await A.fetchAllAccas(conn).then((xs) => xs.find((x: { publicKey: PublicKey }) => x.publicKey.equals(P.accaPda(user.publicKey, 3n))));
    const co = accaCashOut(acc3.account.payout.toNumber(), [{ state: "won" }, { state: "open", prob: 0.4, inPlay: true }]);
    if (!co.ok) throw new Error("in-play acca pricing refused");
    const pre = await usdc(conn, user.publicKey);
    const sig = await cashAcca(3n, BigInt(co.value), [home, over]);
    log(`(d) acca cash out in play (Chelsea won, Over 2.5 live at 40%): returns ${acc3.account.payout.toNumber() / 1e6} → paid ${((await usdc(conn, user.publicKey)) - pre).toFixed(2)} ${link(sig, url)}`);
  }
  // postponed match (bookmaker rule): the Over 2.5 leg of ticket 5 is void → it pays at the other
  // legs' odds (the voided leg's odds come out of the return)
  {
    const t5 = P.accaPda(user.publicKey, 5n);
    const acc5 = await A.fetchAllAccas(conn).then((xs) => xs.find((x: { publicKey: PublicKey }) => x.publicKey.equals(t5)));
    const payout5 = BigInt(acc5.account.payout.toString());
    const overOdds = 0.95 / legs[1].fairProb;
    const newPayout = BigInt(Math.floor(Number(payout5) / overOdds));
    const voidIx = async (who: Keypair, np: bigint) => send(conn, [await A.ixVoidAccaLeg(conn, { operator: who.publicKey, acca: t5, market: over, legIndex: 1, newPayout: np })], [who]);
    await expectFail("void by someone other than the operator", voidIx(deployer, newPayout), "Unauthorized");
    await expectFail("void that cuts the return below the stake", voidIx(operator, 4n * U), "BadVoid");
    const lb = (await A.fetchPool(conn)).liability.toNumber();
    log(`(e) void Over 2.5 leg of a Chelsea + Over double (postponed): returns ${Number(payout5) / 1e6} → ${Number(newPayout) / 1e6} ${link(await voidIx(operator, newPayout), url)}`);
    await expectFail("void the same leg twice", voidIx(operator, newPayout), "BadVoid");
    const pre = await usdc(conn, user.publicKey);
    await send(conn, [await A.ixSettleAcca(conn, t5, user.publicKey, [home, over])], [deployer]);
    const got = (await usdc(conn, user.publicKey)) - pre;
    log(`    settled as won on the remaining leg (Chelsea won): +${got.toFixed(2)} | liability ${lb / 1e6} → ${(await A.fetchPool(conn)).liability.toNumber() / 1e6}`);
    if (Math.round(got * 1e6) !== Number(newPayout)) throw new Error("void payout off");
  }
  log(`resolve Liverpool lost + wind-down: ${(await H.resolveAndWindDown(h, away, "no")).map((x) => link(x, url)).join(" ")}`);
  await expectFail("cash out a ticket whose leg has lost", cashAcca(4n, 1_000_000n, [away, over]), "LegLost");
  for (const [m, side, label] of [[over, "yes", "Over 2.5"], [win, "yes", "goal in window"], [next, "no", "no goal in next window"]] as const) {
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
  await expectFail("settle a cashed-out ticket", (async () => send(conn, [await A.ixSettleAcca(conn, P.accaPda(user.publicKey, 3n), user.publicKey, [home, over])], [deployer]))(), "AlreadySettled");
  {
    const t6 = P.accaPda(user.publicKey, 6n);
    const pre6 = await usdc(conn, user.publicKey);
    await send(conn, [await A.ixSettleAcca(conn, t6, user.publicKey, [over])], [deployer]);
    log(`    locked-odds single (Over 2.5 won) settled: +${((await usdc(conn, user.publicKey)) - pre6).toFixed(2)} (expected ${(4 * singleMult) / 1e4})`);
  }
  log(`settle_acca Liverpool + Over (lost) ${link(await send(conn, [await A.ixSettleAcca(conn, P.accaPda(user.publicKey, 4n), user.publicKey, [away, over])], [deployer]), url)}`);

  // ---------------------------------------------------------------- (f) accounts: handle + 18+ on-chain
  {
    const handle = `fan_${RUN}`.slice(0, 20);
    const reg = (who: Keypair, h: string, adult = true) => (async () => send(conn, [await A.ixRegisterProfile(conn, { owner: who.publicKey, payer: deployer.publicKey, handle: h, adult })], [deployer, who], { feePayer: deployer }))();
    await expectFail("register under 18", reg(user, handle, false), "NotAdult");
    await expectFail("register a handle with capitals", reg(user, "Fan_Upper"), "BadHandle");
    log(`(f) register "${handle}" (18+, terms v1; house pays rent) ${link(await reg(user, handle), url)}`);
    const prof = await A.fetchProfile(conn, user.publicKey);
    if (prof?.handle !== handle || !prof.adult) throw new Error("profile not stored");
    await expectFail("a second account for the same wallet", reg(user, `${handle}x`.slice(0, 20)), "already in use");
    const other = Keypair.generate();
    await expectFail("someone else takes the same handle", reg(other, handle), "already in use");
    const renamed = `${handle.slice(0, 17)}_v2`;
    log(`    rename → "${renamed}" ${link(await send(conn, [await A.ixUpdateHandle(conn, { owner: user.publicKey, payer: deployer.publicKey, oldHandle: handle, handle: renamed })], [deployer, user], { feePayer: deployer }), url)}`);
    log(`    old handle freed: another wallet registers "${handle}" ${link(await reg(other, handle), url)}`);
  }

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
