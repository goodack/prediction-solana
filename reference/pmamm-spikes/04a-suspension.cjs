// Step 4a: there is no pause/suspend instruction. Test the only lever we have: the LP pulling liquidity.
//  soft suspend = withdraw 99% of LP shares (market stays tradeable but razor thin)
//  hard suspend = withdraw 100% (l_zero -> 0, swaps revert InsufficientLiquidity)
// and what each does to the price on resume.
const { PublicKey } = require("@solana/web3.js");
const { BN } = require("@anchor-lang/core");
const { mapAnchorError } = require("@pm-amm/sdk");
const { estimateSwapOutput, i80f48ToNumber } = require("@pm-amm/sdk/math");
const L = require("./lib.cjs");
const err = (e) => JSON.stringify(mapAnchorError(e)) || String(e.message || e).slice(0, 160);
const pct = (p) => (p * 100).toFixed(2) + "%";

(async () => {
  const builder = L.loadKp("builder-wallet.json");
  const player = L.loadKp("player-wallet.json");
  await L.ensureFunds(builder, { usdc: 2000 });
  await L.ensureFunds(player);
  const bc = L.clientFor(builder);
  const pc = L.clientFor(player);

  const { marketPda } = await bc.send.createMarket({ name: "Suspend test: next goal Chelsea", durationSecs: 3600, initialPriceBps: 5000, depositUsdc: 200 });
  const market = new PublicKey(marketPda);
  await pc.send.swap(market, "usdcToYes", 30e6, 0);
  let m = await bc.fetchMarket(market);
  console.log("live price", pct(L.exactPrice(m)));
  const sFull = L.state(m);
  const fullQuote = estimateSwapOutput(sFull.x, sFull.y, sFull.lEff, 50e6 * 0.98, "yes");

  // --- soft suspend ---
  const lp = await bc.fetchLpPosition(market, builder.publicKey);
  const burn = new BN(lp.shares.toString()).muln(99).divn(100);
  let t = Date.now();
  await bc.send.withdrawLiquidity(market, burn);
  console.log(`soft suspend (withdraw 99% shares): ${Date.now() - t}ms`);
  m = await bc.fetchMarket(market);
  console.log(`  price after withdraw ${pct(L.exactPrice(m))}, L0 ${i80f48ToNumber(m.lZero).toFixed(0)}`);
  const y0 = await L.tokenBal(pc.yesMint(market), player.publicKey);
  await pc.send.swap(market, "usdcToYes", 50e6, 0);
  const got = (await L.tokenBal(pc.yesMint(market), player.publicKey)) - y0;
  m = await bc.fetchMarket(market);
  console.log(`  sniper 50 mUSDC -> ${got.toFixed(3)} YES (avg ${(50 / got).toFixed(3)}), price -> ${pct(L.exactPrice(m))}; with full liquidity he'd have got ${(fullQuote.output / 1e6).toFixed(3)} YES`);

  // a deposit at P~1 reverts (InvalidPrice) -> must reprice first
  try { await bc.send.depositLiquidity(market, 200); console.log("  deposit at ~100%: OK"); } catch (e) { console.log("  deposit while price ~100% ->", err(e)); }
  // probe: is the market still usable at all?
  for (const [cl, dir, amt] of [[pc, "yesToUsdc", 10e6], [pc, "yesToNo", 10e6], [bc, "usdcToNo", 0.5e6]]) {
    try { await cl.send.swap(market, dir, amt, 0); console.log(`  ${dir} after snipe: OK`); } catch (e) { console.log(`  ${dir} after snipe ->`, err(e)); }
  }
  console.log("  => thin pool pinned at the clamp: deposit reverts InvalidPrice; some swap directions revert InsufficientVault (in an earlier run on market J5nUkLqG... ALL directions reverted)");

  // --- whale on a normal (non-suspended) pool: same failure mode? ---
  {
    const { marketPda: mp } = await bc.send.createMarket({ name: "Whale test", durationSecs: 3600, initialPriceBps: 5000, depositUsdc: 100 });
    const mk = new PublicKey(mp);
    for (const amt of [100, 300]) {
      try { await pc.send.swap(mk, "usdcToYes", amt * 1e6, 0); } catch (e) { console.log(`whale buy ${amt}:`, err(e)); }
      console.log(`whale bought ${amt} YES on a 100-mUSDC pool -> price ${pct(L.exactPrice(await bc.fetchMarket(mk)))}`);
    }
    try { await pc.send.swap(mk, "usdcToNo", 5e6, 0); console.log("  counter-trade buy NO 5: OK ->", pct(L.exactPrice(await bc.fetchMarket(mk)))); } catch (e) { console.log("  counter-trade buy NO 5 ->", err(e)); }
  }

  // --- hard suspend on a fresh market ---
  {
    const { marketPda: mp } = await bc.send.createMarket({ name: "Hard suspend test", durationSecs: 3600, initialPriceBps: 5000, depositUsdc: 200 });
    const mk = new PublicKey(mp);
    await pc.send.swap(mk, "usdcToYes", 30e6, 0);
    console.log(`hard-suspend market live price ${pct(L.exactPrice(await bc.fetchMarket(mk)))}`);
    const lp2 = await bc.fetchLpPosition(mk, builder.publicKey);
    t = Date.now();
    await bc.send.withdrawLiquidity(mk, new BN(lp2.shares.toString()));
    m = await bc.fetchMarket(mk);
    console.log(`hard suspend (withdraw 100%): ${Date.now() - t}ms totalLpShares=${m.totalLpShares.toString()} lZero=${m.lZero.toString()}`);
    for (const dir of ["usdcToYes", "yesToUsdc"]) {
      try { await pc.send.swap(mk, dir, 1e6, 0); console.log(`  ${dir} while suspended: UNEXPECTED OK`); } catch (e) { console.log(`  ${dir} while suspended ->`, err(e)); }
    }
    console.log(`  builder got back ${await L.tokenBal(bc.yesMint(mk), builder.publicKey)} YES / ${await L.tokenBal(bc.noMint(mk), builder.publicKey)} NO (redeem_pair the overlap for USDC)`);
    t = Date.now();
    await bc.send.depositLiquidity(mk, 200);
    console.log(`resume (deposit 200): ${Date.now() - t}ms price ${pct(L.exactPrice(await bc.fetchMarket(mk)))}  <- snaps back to initial_price_bps seed, NOT last traded price`);
    const r = await L.reprice(bc, mk, 0.8);
    console.log(`  reprice to new fair 80%: ${r.direction} ${(r.amountIn / 1e6).toFixed(3)} mUSDC -> ${pct(r.pAfter)} ${r.ms}ms`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
