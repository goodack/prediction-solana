const { Connection, PublicKey } = require("@solana/web3.js");
(async () => {
  const c = new Connection("https://api.devnet.solana.com", "confirmed");
  const sigs = await c.getSignaturesForAddress(new PublicKey("9xe1gCVh7kNqjfRbidVUpWBcS2A4EstvkBMkxc34LWRR"), { limit: 100 });
  console.log("whistl txs:", sigs.length);
  let shown = 0;
  for (const s of sigs) {
    const tx = await c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
    const logs = tx?.meta?.logMessages || [];
    if (logs.some(l => l.includes("6pW64gN1"))) {
      console.log("\n", s.signature, new Date(s.blockTime * 1000).toISOString(), "err=", JSON.stringify(s.err));
      console.log(logs.filter(l => /invoke|Instruction:|return|success|failed|Error|Program log/.test(l)).slice(0, 14).join("\n"));
      if (++shown >= 3) break;
    }
    await new Promise(r => setTimeout(r, 300));
  }
})();
