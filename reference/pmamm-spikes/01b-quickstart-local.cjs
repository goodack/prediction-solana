// Step 1: binary market create -> swap -> read price (same flow as examples/quickstart-devnet, via lib.cjs).
const { PublicKey } = require("@solana/web3.js");
const { estimateSwapOutput } = require("@pm-amm/sdk/math");
const L = require("./lib.cjs");

(async () => {
  const kp = L.loadKp("builder-wallet.json");
  await L.ensureFunds(kp);
  const client = L.clientFor(kp);
  console.log("cluster", L.CLUSTER, "wallet", kp.publicKey.toBase58(), "mUSDC", await L.usdcBal(kp.publicKey));

  let t = Date.now();
  const { marketId, marketPda, signature } = await client.send.createMarket({
    name: "Quickstart: Will Arsenal win?",
    durationSecs: 3600,
    initialPriceBps: 5000,
    depositUsdc: 50,
  });
  const createMs = Date.now() - t;
  const ci = await L.txInfo(signature);
  console.log(`createMarket id=${marketId} pda=${marketPda} ${createMs}ms CU=${ci.cu} fee=${ci.fee} sig=${signature}`);

  const market = new PublicKey(marketPda);
  let m = await client.fetchMarket(market);
  const s0 = L.state(m);
  console.log(`price before ${(s0.price * 100).toFixed(2)}%  x=${s0.x} y=${s0.y} L0=${s0.lZero.toFixed(2)} Leff=${s0.lEff.toFixed(0)}`);

  const amountIn = 5_000_000;
  const { output, priceAfter } = estimateSwapOutput(s0.x, s0.y, s0.lEff, amountIn * 0.98, "yes");
  const minOut = Math.floor(output * 0.99);
  t = Date.now();
  const sig = await client.send.swap(market, "usdcToYes", amountIn, minOut);
  const swapMs = Date.now() - t;
  const si = await L.txInfo(sig);
  m = await client.fetchMarket(market);
  const s1 = L.state(m);
  const yes = await L.tokenBal(client.yesMint(market), kp.publicKey);
  console.log(`swap 5 mUSDC->YES ${swapMs}ms CU=${si.cu} fee=${si.fee} sig=${sig}`);
  console.log(`got ${yes} YES (est ${(output / 1e6).toFixed(4)}), price after ${(s1.price * 100).toFixed(2)}% (est ${(priceAfter * 100).toFixed(2)}%)`);
  console.log("swap logs:\n  " + si.logs.join("\n  "));
})().catch((e) => { console.error(e); process.exit(1); });
