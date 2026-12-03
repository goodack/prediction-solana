// Step 6: exercise examples/burner-wallet/burner.ts headlessly (Node + a localStorage shim) on devnet.
// Persists the burner to ./burner-store.json so re-runs reuse it (no extra faucet claims).
import * as fs from "fs";
const STORE = __dirname + "/burner-store.json";
const mem: Record<string, string> = fs.existsSync(STORE) ? JSON.parse(fs.readFileSync(STORE, "utf8")) : {};
(globalThis as any).localStorage = {
  getItem: (k: string) => mem[k] ?? null,
  setItem: (k: string, v: string) => { mem[k] = v; fs.writeFileSync(STORE, JSON.stringify(mem)); },
  removeItem: (k: string) => { delete mem[k]; fs.writeFileSync(STORE, JSON.stringify(mem)); },
};
const { Connection, PublicKey } = require("@solana/web3.js");
const B = require("./burner.ts");

(async () => {
  const conn = new Connection(B.DEVNET.rpc, "confirmed");
  const kp = B.loadOrCreateBurner();
  console.log("burner", kp.publicKey.toBase58());
  const t = Date.now();
  const r = await B.ensureFunded(conn, kp.publicKey);
  console.log(`ensureFunded ${Date.now() - t}ms ->`, JSON.stringify(r));
  console.log("balances", JSON.stringify(await B.getBalances(conn, kp.publicKey)));
  const client = B.createBurnerClient(conn, kp);
  const market = new PublicKey(process.env.MARKET || "PE8KK32ypgQpP62RKU7ManjGpRUqCHceY1KHW6zRc6q");
  try {
    const sig = await client.send.swap(market, "usdcToYes", 2_000_000, 0);
    console.log("burner swap OK", sig);
  } catch (e: any) {
    console.log("burner swap FAILED:", String(e.message || e).split("\n")[0]);
  }
  console.log("balances after", JSON.stringify(await B.getBalances(conn, kp.publicKey)));
})();
