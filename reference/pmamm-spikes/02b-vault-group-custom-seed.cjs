// Step 2b: the only way found to open a GROUP with non-uniform seeds (e.g. 1X2 at 40/27/33):
// a multi-outcome commitment vault. Leg seed = leg_total / total. Legs launch with ZERO liquidity
// (l_zero = 0), so the house then deposit_liquidity()s each leg, which bootstraps at the custom seed.
const { PublicKey } = require("@solana/web3.js");
const { sumProbabilities } = require("@pm-amm/sdk/math");
const L = require("./lib.cjs");

(async () => {
  const kp = L.loadKp("builder-wallet.json");
  await L.ensureFunds(kp, { usdc: 2000 });
  const client = L.clientFor(kp);
  const KICKOFF = Date.parse("2026-12-05T15:00:00Z") / 1000;
  const now = await L.chainNow();
  const t0 = Date.now();
  const { vaultPda } = await client.send.createVaultGroup({
    name: "CHE v LIV 1X2",
    legNames: ["Chelsea", "Draw", "Liverpool"],
    commitDurationSecs: 60,
    marketDurationSecs: KICKOFF + 7200 - now - 60,
    minTotalUsdc: 3,
  });
  const vault = new PublicKey(vaultPda);
  console.log("vault group", vaultPda);
  // commits encode the opening odds: 40 / 27 / 33
  for (const [i, amt] of [[0, 40], [1, 27], [2, 33]]) await client.send.vaultCommitGroup(vault, i, amt);
  const v = await client.fetchVaultGroup(vault);
  const waitS = v.commitEndTs.toNumber() - (await L.chainNow()) + 2;
  console.log(`committed 40/27/33, waiting ${waitS}s for commit window to close`);
  await L.sleep(waitS * 1000);
  const { groupPda } = await client.send.launchVaultGroupMarket(vault);
  const group = new PublicKey(groupPda);
  const legs = [];
  for (let i = 0; i < 3; i++) legs.push(new PublicKey((await client.send.launchVaultGroupLeg(vault, group, i)).marketPda));
  for (const l of legs) {
    const m = await client.fetchMarket(l);
    console.log(`leg ${l.toBase58()} initialPriceBps=${m.initialPriceBps} lZero=${m.lZero.toString()} authority=${m.authority.toBase58()}`);
  }
  // seed liquidity at the custom prices
  for (const l of legs) await client.send.depositLiquidity(l, 200);
  const ps = [];
  for (const l of legs) ps.push(L.exactPrice(await client.fetchMarket(l)));
  console.log("after deposits:", ps.map((p) => (p * 100).toFixed(2) + "%").join(" / "), "sum", (sumProbabilities(ps) * 100).toFixed(2) + "%");
  const g = await client.fetchGroup(group);
  console.log(`group ${groupPda} authority=${g.authority.toBase58()} totalSeededBps=${g.totalSeededBps} endTs=${new Date(g.endTs.toNumber() * 1000).toISOString()}`);
  // committers hold the YES of their leg (1:1 with commit)
  for (let i = 0; i < 3; i++) await client.send.claimCommitterGroup(vault, group, legs[i], i);
  for (let i = 0; i < 3; i++) console.log(`leg ${i} YES held by committer:`, await L.tokenBal(client.yesMint(legs[i]), kp.publicKey));
  console.log(`total wall time ${((Date.now() - t0) / 1000).toFixed(1)}s`);
})().catch((e) => { console.error(e); process.exit(1); });
