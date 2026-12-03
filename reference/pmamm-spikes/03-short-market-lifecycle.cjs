// Step 3: short "goal in next 5 min" binary + a short 3-leg group; trade from a 2nd (player) wallet,
// wait for expiry, resolve as authority, claim. Measures: min duration, latency, CU, fee routing,
// LP outcome after resolution, and the error surface around end_ts.
const { PublicKey } = require("@solana/web3.js");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { mapAnchorError } = require("@pm-amm/sdk");
const { i80f48ToNumber } = require("@pm-amm/sdk/math");
const L = require("./lib.cjs");

const err = (e) => JSON.stringify(mapAnchorError(e)) || String(e.message || e).slice(0, 160);
async function timed(label, fn) {
  const t = Date.now();
  const sig = await fn();
  const ms = Date.now() - t;
  const info = typeof sig === "string" ? await L.txInfo(sig) : null;
  console.log(`${label}: ${ms}ms${info ? ` CU=${info.cu} fee=${info.fee}lamports` : ""}${typeof sig === "string" ? " sig=" + sig : ""}`);
  return { sig, ms, info };
}

(async () => {
  const builder = L.loadKp("builder-wallet.json");
  const player = L.loadKp("player-wallet.json");
  await L.ensureFunds(builder, { usdc: 2000 });
  await L.ensureFunds(player, { usdc: 1000 });
  const bc = L.clientFor(builder);
  const pc = L.clientFor(player);

  // --- min duration probe (end_ts must be > now + 300) ---
  for (const d of (process.env.CLUSTER === "devnet" ? [299] : [120, 299, 300, 302])) {
    try {
      const r = await bc.send.createMarket({ name: `dur ${d}`, durationSecs: d, initialPriceBps: 5000 });
      console.log(`duration ${d}s -> OK (market ${r.marketPda})`);
    } catch (e) {
      console.log(`duration ${d}s -> ${err(e)}`);
    }
  }

  // --- the in-play micro market ---
  const DUR = 305;
  const { marketPda, signature: cSig } = await bc.send.createMarket({
    name: "CHE v LIV: goal 60-65 min?", durationSecs: DUR, initialPriceBps: 2500, depositUsdc: 100,
  });
  const market = new PublicKey(marketPda);
  const ci = await L.txInfo(cSig);
  console.log(`created ${marketPda} (create+deposit tx CU=${ci.cu})`);
  const SKIP_GROUP = process.env.CLUSTER === "devnet";
  const grp = SKIP_GROUP ? null : await bc.flows.createGroup({ name: "Next goal (short)", legNames: ["Chelsea", "No goal", "Liverpool"], durationSecs: DUR, budgetPerLegUsdc: 50 });
  const legs = SKIP_GROUP ? [] : grp.legMarketIds.map((id) => bc.marketPda(id));
  if (!SKIP_GROUP) console.log(`short group ${grp.groupPda}`);

  const creatorAta = getAssociatedTokenAddressSync(L.USDC_MINT, builder.publicKey);
  const daoAta = getAssociatedTokenAddressSync(L.USDC_MINT, L.PROTOCOL_DAO, true);
  const bal = async () => ({ creator: await L.usdcBal(builder.publicKey), dao: await L.usdcBal(L.PROTOCOL_DAO), player: await L.usdcBal(player.publicKey) });
  const b0 = await bal();

  // --- player trades ---
  await timed("player buy YES 10 (1st swap, creates YES/NO ATAs)", () => pc.send.swap(market, "usdcToYes", 10_000_000, 0));
  const sw2 = await timed("player buy YES 10 (2nd swap, ATAs exist)", () => pc.send.swap(market, "usdcToYes", 10_000_000, 0));
  const yes = await L.tokenBal(pc.yesMint(market), player.publicKey);
  const sellYes = Math.floor(yes * 0.25 * 1e6);
  const pBeforeSell = await L.usdcBal(player.publicKey);
  await timed(`player sell ${(sellYes / 1e6).toFixed(3)} YES -> USDC`, () => pc.send.swap(market, "yesToUsdc", sellYes, 0));
  const sellProceeds = (await L.usdcBal(player.publicKey)) - pBeforeSell;
  await timed("player buy NO 5", () => pc.send.swap(market, "usdcToNo", 5_000_000, 0));
  await timed("player YES->NO 1 (fee-free)", () => pc.send.swap(market, "yesToNo", 1_000_000, 0));
  if (!SKIP_GROUP) await timed("player buy group leg1 YES 10", () => pc.send.swap(legs[1], "usdcToYes", 10_000_000, 0));
  const b1 = await bal();
  // expected fee: 2% of USDC-in (10+10+5+10) + 2% of gross USDC-out on the sell
  const usdcIn = SKIP_GROUP ? 25 : 35;
  const grossOut = sellProceeds / 0.98;
  const fee = 0.02 * usdcIn + 0.02 * grossOut;
  console.log(`fees: creator +${(b1.creator - b0.creator).toFixed(6)} dao +${(b1.dao - b0.dao).toFixed(6)} | expected each ~${(fee / 2).toFixed(6)} (total fee ${fee.toFixed(6)})`);
  console.log(`price now ${(L.exactPrice(await bc.fetchMarket(market)) * 100).toFixed(2)}%`);

  // --- early resolve must fail ---
  try { await bc.send.resolveMarket(market, "yes"); console.log("early resolve: UNEXPECTED OK"); } catch (e) { console.log("early resolve ->", err(e)); }
  // --- non-authority resolve must fail ---
  try { await pc.send.resolveMarket(market, "yes"); } catch (e) { console.log("player resolve ->", err(e)); }

  // --- wait for expiry ---
  const m = await bc.fetchMarket(market);
  const wait = m.endTs.toNumber() - (await L.chainNow()) + 2;
  console.log(`waiting ${wait}s for end_ts...`);
  await L.sleep(wait * 1000);
  try { await pc.send.swap(market, "usdcToYes", 1_000_000, 0); console.log("post-expiry swap: UNEXPECTED OK"); } catch (e) { console.log("post-expiry swap ->", err(e)); }

  const r = await timed("resolve YES (authority)", () => bc.send.resolveMarket(market, "yes"));
  const pPre = await L.usdcBal(player.publicKey);
  const pYes = await L.tokenBal(pc.yesMint(market), player.publicKey);
  const pNo = await L.tokenBal(pc.noMint(market), player.publicKey);
  await timed("player claimWinnings", () => pc.send.claimWinnings(market));
  console.log(`player held ${pYes} YES / ${pNo} NO -> received ${((await L.usdcBal(player.publicKey)) - pPre).toFixed(6)} mUSDC`);

  // --- LP (builder) after resolution: claim_lp_residuals -> claim_winnings ---
  const lp = await bc.fetchLpPosition(market, builder.publicKey);
  console.log(`LP shares=${i80f48ToNumber(lp.shares).toFixed(3)} deposited=${lp.collateralDeposited.toNumber() / 1e6}`);
  const bPre = await L.usdcBal(builder.publicKey);
  await timed("builder claimLpResiduals", () => bc.send.claimLpResiduals(market));
  const bYes = await L.tokenBal(bc.yesMint(market), builder.publicKey);
  const bNo = await L.tokenBal(bc.noMint(market), builder.publicKey);
  await timed("builder claimWinnings", () => bc.send.claimWinnings(market));
  const lpBack = (await L.usdcBal(builder.publicKey)) - bPre;
  const vaultLeft = (await L.conn.getTokenAccountBalance(bc.marketVault(market))).value.uiAmount;
  console.log(`LP residuals ${bYes} YES / ${bNo} NO -> LP got back ${lpBack.toFixed(6)} of 100 deposited; market vault left ${vaultLeft}`);
  const mFinal = await bc.fetchMarket(market);
  console.log(`market resolved=${mFinal.resolved} winningSide=${mFinal.winningSide} reserves x=${i80f48ToNumber(mFinal.reserveYes)} y=${i80f48ToNumber(mFinal.reserveNo)}`);

  // --- group resolution ---
  if (SKIP_GROUP) return;
  try { await bc.send.resolveMarket(legs[1], "yes"); } catch (e) { console.log("direct resolve of group leg ->", err(e)); }
  const t = Date.now();
  await bc.flows.resolveGroup({ group: new PublicKey(grp.groupPda), legMarkets: legs, winningLeg: 1 });
  console.log(`flows.resolveGroup (header + cascade in 1 tx) ${Date.now() - t}ms`);
  for (let i = 0; i < 3; i++) {
    const lm = await bc.fetchMarket(legs[i]);
    console.log(`  leg ${i} resolved=${lm.resolved} winningSide=${lm.winningSide}`);
  }
  const pg0 = await L.usdcBal(player.publicKey);
  const claimed = await pc.flows.claimAllGroupWinnings({ legMarkets: legs });
  console.log(`player claimAllGroupWinnings legs=${claimed.legsClaimed} received ${((await L.usdcBal(player.publicKey)) - pg0).toFixed(6)}`);
})().catch((e) => { console.error(e); process.exit(1); });
