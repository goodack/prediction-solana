import { Connection } from "@solana/web3.js";
import { kp, rpcUrl, usdc } from "./lib";
(async () => {
  process.env.CLUSTER = "devnet";
  const conn = new Connection(rpcUrl(), "confirmed");
  for (const n of ["deployer-NTvf","pmamm-builder-YtNY","pmamm-player-DUH8","acca-test-user","quoter","txodds-devnet-JCTT","operator"]) {
    const k = kp(n + ".json");
    console.log(n, k.publicKey.toBase58(), (await conn.getBalance(k.publicKey))/1e9, "SOL", await usdc(conn, k.publicKey), "mUSDC");
  }
  process.exit(0);
})();
