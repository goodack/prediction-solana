/** Router smoke test: quote singles on open EPL markets; book one Polymarket-priced single on-chain. */
import { Keypair, Transaction } from "@solana/web3.js";
const base = process.argv[2] ?? "https://accana.vercel.app";
const post = async (u: string, b: unknown) => {
  const r = await fetch(base + u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
};
(async () => {
  const kp = Keypair.generate();
  const user = kp.publicKey.toBase58();
  await post("/api/fund", { user }).catch(async () => fetch("https://pm-amm-devnet.vercel.app/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: user, role: "player" }) }));
  for (let i = 0; i < 20; i++) {
    const me = await (await fetch(`${base}/api/me?w=${user}`)).json();
    if (me.usdc >= 25) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  const s = await (await fetch(base + "/api/state")).json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ms = s.fixtures.filter((f: any) => f.league === "epl" && f.phase === "pre").flatMap((f: any) => f.markets.filter((m: any) => m.status === "open").map((m: any) => ({ f, m })));
  let booked = false;
  for (const { f, m } of ms) {
    const q = await post("/api/single/quote", { user, market: m.address, side: "yes", amount: 25 }).catch((e) => ({ error: e.message }));
    console.log(`${f.home.short} v ${f.away.short} ${m.kind} 25 → ${q.route ? `${q.route.tag}: best ${q.route.best} @ ${q.route.odds} (Accana ${q.route.accanaOdds}, Polymarket ${q.route.polyOdds}, depth $${q.depth})` : q.error ?? "no route"}`);
    if (!booked && q.quote) {
      const built = await post("/api/tx/build", { kind: "acca", quote: q.quote, sig: q.sig, user });
      const tx = Transaction.from(Buffer.from(built.tx, "base64"));
      tx.partialSign(kp);
      const { sig } = await post("/api/tx/send", { tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), meta: built.meta, token: built.token });
      const me = await (await fetch(`${base}/api/me?w=${user}`)).json();
      console.log(`  ✓ booked as a locked-odds single @ ${q.quote.offeredDecimal} → returns ${q.quote.payout / 1e6}; tickets: ${me.accas.length} (${sig.slice(0, 16)}…)`);
      booked = true;
    }
  }
  process.exit(booked ? 0 : 1);
})();
