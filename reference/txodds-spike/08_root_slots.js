// Decode daily_scores_roots: 8B discriminator + 8B header + 288 x 32B roots (one per 5-min UTC slot). Mainnet, read-only.
const { Connection, PublicKey } = require("@solana/web3.js");
const pid = new PublicKey("9ExbZjAapQww1vfcisDmrngPinHTEfpjYRWMunJgcKaA");
const u16le = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
(async () => {
  const c = new Connection("https://api.mainnet-beta.solana.com");
  const today = Math.floor(Date.now() / 86400000);
  for (const d of [today - 3, today - 2, today - 1, today]) {
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from("daily_scores_roots"), u16le(d)], pid);
    const a = await c.getAccountInfo(pda); if (!a) { console.log(d, "missing"); continue; }
    const body = a.data.subarray(16); const filled = [];
    for (let i = 0; i < 288; i++) if (body.subarray(i * 32, i * 32 + 32).some((x) => x)) filled.push(i);
    const hhmm = (i) => `${String(Math.floor(i * 5 / 60)).padStart(2, "0")}:${String(i * 5 % 60).padStart(2, "0")}`;
    // compress runs
    const runs = []; let s = null, p = null;
    for (const i of filled) { if (s === null) s = p = i; else if (i === p + 1) p = i; else { runs.push([s, p]); s = p = i; } } if (s !== null) runs.push([s, p]);
    console.log(`${new Date(d * 86400000).toISOString().slice(0, 10)} header=${a.data.subarray(8, 16).toString("hex")} filled ${filled.length}/288 slots: ${runs.map(([x, y]) => `${hhmm(x)}-${hhmm(y + 1)}`).join(", ")}`);
  }
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("daily_scores_roots"), u16le(today)], pid);
  const sigs = await c.getSignaturesForAddress(pda, { limit: 3 });
  for (const s of sigs) { const t = await c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
    console.log("write tx", new Date(s.blockTime * 1000).toISOString(), t.meta.logMessages.filter(l => /Instruction:/.test(l)).join(","), "signer", t.transaction.message.staticAccountKeys[0].toBase58()); }
})();
