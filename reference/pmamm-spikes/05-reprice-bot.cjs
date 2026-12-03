// Step 5 + 4e: reprice bot. Feed a sequence of target probabilities (as an odds feed would) and, for each,
// compute the closed-form swap (lib.quoteReprice) and execute it. Meanwhile a websocket
// onAccountChange subscription on the market measures how fast a UI would see the new price.
// Usage: CLUSTER=devnet MARKET=<pda> node 05-reprice-bot.cjs
const { PublicKey } = require("@solana/web3.js");
const L = require("./lib.cjs");

const TARGETS = (process.env.TARGETS || "0.42,0.47,0.55,0.38,0.40,0.62").split(",").map(Number);

(async () => {
  const kp = L.loadKp("builder-wallet.json");
  await L.ensureFunds(kp, { usdc: 2000 });
  const bc = L.clientFor(kp);
  let market;
  if (process.env.MARKET) market = new PublicKey(process.env.MARKET);
  else market = new PublicKey((await bc.send.createMarket({ name: "Reprice bot test", durationSecs: 7200, initialPriceBps: 4000, depositUsdc: 200 })).marketPda);
  console.log("market", market.toBase58());

  // 4e: websocket price stream (no program events exist; the Market account itself is the feed)
  const seen = [];
  const subId = L.conn.onAccountChange(market, (acc, ctx) => {
    const m = bc.program.coder.accounts.decode("market", acc.data);
    seen.push({ t: Date.now(), slot: ctx.slot, price: L.exactPrice(m) });
  }, "confirmed");
  await L.sleep(1500);

  const rows = [];
  for (const target of TARGETS) {
    const tSend = Date.now();
    const r = await L.reprice(bc, market, target);
    const ws = seen.find((s) => s.t >= tSend && Math.abs(s.price - r.pAfter) < 1e-6);
    rows.push({ target, ...r, wsMs: ws ? ws.t - tSend : null });
    const cost = r.amountIn / 1e6;
    console.log(`target ${(target * 100).toFixed(1)}% from ${(r.p0 * 100).toFixed(2)}%: ${r.direction} ${cost.toFixed(3)} mUSDC -> ${(r.pAfter * 100).toFixed(3)}% err ${(r.err * 1e4).toFixed(2)}bps | fetch+quote+send+confirm+refetch ${r.ms}ms | ws price seen +${ws ? ws.t - tSend : "?"}ms | sig ${r.sig}`);
    await L.sleep(Number(process.env.GAP_MS || 1500));
  }
  await L.conn.removeAccountChangeListener(subId);
  const errs = rows.map((r) => Math.abs(r.err * 1e4));
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
  console.log(`\nsummary: n=${rows.length} max|err|=${Math.max(...errs).toFixed(3)}bps median latency ${ms[Math.floor(ms.length / 2)]}ms max ${ms[ms.length - 1]}ms, ws updates seen ${seen.length}`);
  const inv = { yes: await L.tokenBal(bc.yesMint(market), kp.publicKey), no: await L.tokenBal(bc.noMint(market), kp.publicKey) };
  console.log(`bot inventory after: ${inv.yes.toFixed(3)} YES / ${inv.no.toFixed(3)} NO (repricing by trading = the house takes positions)`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
