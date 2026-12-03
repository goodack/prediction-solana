// Read-only: decode TxLINE pricing matrix + check daily root accounts on devnet and mainnet.
const anchor = require("@coral-xyz/anchor");
const { Connection, PublicKey } = require("@solana/web3.js");
const NETS = {
  devnet: { rpc: "https://api.devnet.solana.com", idl: require("../examples/devnet/idl/txoracle.json") },
  mainnet: { rpc: "https://api.mainnet-beta.solana.com", idl: require("../examples/mainnet/idl/txoracle.json") },
};
const u16le = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
(async () => {
  for (const [name, n] of Object.entries(NETS)) {
    const conn = new Connection(n.rpc, "confirmed");
    const pid = new PublicKey(n.idl.address);
    const coder = new anchor.BorshAccountsCoder(n.idl);
    console.log(`\n=== ${name} program ${pid.toBase58()} (idl v${n.idl.metadata.version})`);
    const progInfo = await conn.getAccountInfo(pid);
    console.log("program executable:", progInfo?.executable, "owner:", progInfo?.owner.toBase58());
    const [pm] = PublicKey.findProgramAddressSync([Buffer.from("pricing_matrix")], pid);
    const pmInfo = await conn.getAccountInfo(pm);
    if (pmInfo) {
      const m = coder.decode("PricingMatrix", pmInfo.data);
      console.log("pricing_matrix", pm.toBase58());
      for (const r of m.rows) console.log("  row", JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v?.toString?.() ?? v]))));
    }
    const today = Math.floor(Date.now() / 86400000);
    for (const d of [today - 1, today]) {
      for (const seed of ["daily_scores_roots", "daily_batch_roots"]) {
        const [pda] = PublicKey.findProgramAddressSync([Buffer.from(seed), u16le(d)], pid);
        const info = await conn.getAccountInfo(pda);
        console.log(`${seed} day=${d} ${pda.toBase58()} -> ${info ? `exists, ${info.data.length} bytes, owner ok=${info.owner.equals(pid)}, nonzero bytes=${info.data.filter(x=>x).length}` : "MISSING"}`);
      }
    }
    // recent tx activity on scores root (publishing cadence)
    const [todayScores] = PublicKey.findProgramAddressSync([Buffer.from("daily_scores_roots"), u16le(today)], pid);
    const sigs = await conn.getSignaturesForAddress(todayScores, { limit: 10 });
    console.log("last writes to today's scores root:", sigs.map(s => new Date(s.blockTime * 1000).toISOString().slice(11, 19)).join(" "));
    const ps = await conn.getSignaturesForAddress(pid, { limit: 20 });
    console.log("last 20 program txs (UTC):", ps.map(s => new Date(s.blockTime * 1000).toISOString().slice(11, 19)).join(" "));
  }
})().catch(e => { console.error(e); process.exit(1); });
