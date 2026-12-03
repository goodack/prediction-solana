// Step 2: 3-leg 1X2 group for a real PL fixture (Chelsea v Liverpool, Sat 5 Dec 2026, 15:00 UK, provisional).
//  a) prove the on-chain seed constraint: a leg seeded at a custom price cannot attach to a group
//  b) create the group via flows.createGroup (legs forced to 3333 bps), read prices + sum
//  c) reprice legs to bookmaker-style targets with the closed-form reprice swap, re-read sum
//  d) a single bet on one leg: show sum drift (legs are independent AMMs)
const { PublicKey } = require("@solana/web3.js");
const { sumProbabilities, groupDriftPct } = require("@pm-amm/sdk/math");
const { randomBytes } = require("crypto");
const L = require("./lib.cjs");

const KICKOFF = Date.parse("2026-12-05T15:00:00Z") / 1000;
const END_TS = KICKOFF + 2 * 3600; // close ~FT (see report: no early close/pause exists)
const TARGETS = [0.4, 0.27, 0.33]; // Chelsea / Draw / Liverpool (illustrative, ~bookmaker no-vig)

async function legPrices(client, legs) {
  const out = [];
  for (const l of legs) out.push(L.exactPrice(await client.fetchMarket(l)));
  return out;
}
const fmt = (ps) => ps.map((p) => (p * 100).toFixed(2) + "%").join(" / ") + `  sum=${(sumProbabilities(ps) * 100).toFixed(2)}%`;

(async () => {
  const kp = L.loadKp("builder-wallet.json");
  await L.ensureFunds(kp, { usdc: 2000 });
  const client = L.clientFor(kp);
  const now = await L.chainNow();

  // (a) custom-seed leg -> attach must fail (skip on devnet to save SOL: SKIP_A=1)
  if (!process.env.SKIP_A) {
    const groupId = randomBytes(6).readUIntLE(0, 6);
    const marketId = randomBytes(6).readUIntLE(0, 6);
    const group = client.groupPda(groupId);
    const market = client.marketPda(marketId);
    const endTs = now + 3600;
    await client.sendIxs([
      await client.ix.initializeGroupMarket({ authority: kp.publicKey, groupId, endTs, name: "seedtest", legCount: 3 }),
    ]);
    await client.sendIxs([
      require("@solana/web3.js").ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      await client.ix.initializeMarket({ authority: kp.publicKey, marketId, endTs, name: "Home 45%", initialPriceBps: 4500 }),
    ]);
    try {
      await client.sendIxs([await client.ix.attachLegToGroup({ authority: kp.publicKey, group, market, legIndex: 0 })]);
      console.log("(a) UNEXPECTED: custom-seed leg attached");
    } catch (e) {
      const { mapAnchorError } = require("@pm-amm/sdk");
      console.log("(a) attach custom-seed (4500 bps) leg ->", JSON.stringify(mapAnchorError(e)) || e.message.slice(0, 200));
    }
  }

  // (b) real group
  let t = Date.now();
  const res = await client.flows.createGroup(
    { name: "Chelsea v Liverpool 5 Dec 1X2", legNames: ["Chelsea", "Draw", "Liverpool"], durationSecs: END_TS - now, budgetPerLegUsdc: Number(process.env.LEG_USDC || 200) },
    (label, step) => console.log(`   flow step ${step}: ${label}`),
  );
  console.log(`(b) createGroup ${Date.now() - t}ms group=${res.groupPda} legIds=${res.legMarketIds.join(",")}`);
  const legs = res.legMarketIds.map((id) => client.marketPda(id));
  legs.forEach((l, i) => console.log(`    leg ${i} ${["Chelsea", "Draw", "Liverpool"][i]} = ${l.toBase58()}`));
  const g = await client.fetchGroup(new PublicKey(res.groupPda));
  console.log(`    group endTs=${new Date(g.endTs.toNumber() * 1000).toISOString()} legCount=${g.legCount} totalSeededBps=${g.totalSeededBps}`);
  console.log("    prices after create:", fmt(await legPrices(client, legs)));

  // (c) reprice to targets
  for (let i = 0; i < 3; i++) {
    const r = await L.reprice(client, legs[i], TARGETS[i]);
    console.log(`(c) leg ${i} sig=${r.sig}`); console.log(`    leg ${i} ${(r.p0 * 100).toFixed(2)}% -> target ${(TARGETS[i] * 100).toFixed(2)}%: ${r.direction} ${(r.amountIn / 1e6).toFixed(3)} mUSDC, got ${(r.pAfter * 100).toFixed(3)}% (err ${(r.err * 1e4).toFixed(2)} bps) ${r.ms}ms`);
  }
  let ps = await legPrices(client, legs);
  console.log("    prices after reprice:", fmt(ps), `drift=${groupDriftPct(ps).toFixed(3)}%`);

  // (d) a punter bets 50 mUSDC on Chelsea YES
  const player = L.loadKp("player-wallet.json");
  await L.ensureFunds(player);
  const pc = L.clientFor(player);
  const BET = Number(process.env.BET || 50);
  await pc.send.swap(legs[0], "usdcToYes", BET * 1e6, 0);
  ps = await legPrices(client, legs);
  console.log(`(d) after ${BET} mUSDC`+" on Chelsea YES:", fmt(ps), `drift=${groupDriftPct(ps).toFixed(3)}%`);

  // (e) alternative: 3 independent (ungrouped) binaries seeded at fair prices in one go
  const indep = [];
  for (let i = 0; i < 3; i++) {
    const r = await client.send.createMarket({ name: `CHE v LIV 5 Dec: ${["Chelsea win", "Draw", "Liverpool win"][i]}`, durationSecs: END_TS - (await L.chainNow()), initialPriceBps: Math.round(TARGETS[i] * 10000), depositUsdc: Number(process.env.LEG_USDC || 200) });
    indep.push(new PublicKey(r.marketPda));
    console.log(`(e) independent binary ${i} ${r.marketPda} sig=${r.signature}`);
  }
  console.log("(e) independent binaries prices:", fmt(await legPrices(client, indep)));

  require("fs").writeFileSync(
    "state-02-group-" + L.CLUSTER + ".json",
    JSON.stringify({ groupPda: res.groupPda, legs: legs.map((l) => l.toBase58()), legIds: res.legMarketIds, indep: indep.map((l) => l.toBase58()), endTs: END_TS }, null, 2),
  );
})().catch((e) => { console.error(e); process.exit(1); });
