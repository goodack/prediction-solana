/** SOL / mUSDC of every wallet the live system spends from (thresholds = when the loop alerts). */
import { Connection, PublicKey } from "@solana/web3.js";
import * as P from "../src/lib/chain/pda";
import { kp, rpcUrl, usdc } from "./lib";
(async () => {
  process.env.CLUSTER = "devnet";
  const conn = new Connection(rpcUrl(), "confirmed");
  const rows: [string, PublicKey, number, string][] = [
    ["operator (suspend/resolve/settle fees)", kp("operator.json").publicKey, 0.5, "suspensions stop at 0"],
    ["authority PDA (market rent)", P.authorityPda(), 1, "goal windows stop at ~0; auto-open stops < 2"],
    ["sponsor (relay fees + bettor rent)", kp("sponsor.json").publicKey, 0.5, "bets stop at 0"],
    ["deployer / admin (upgrades, top-ups)", kp("deployer-NTvf.json").publicKey, 2, "can't upgrade or refill"],
    ["quoter", kp("quoter.json").publicKey, 0, "signs only"],
    ["TxODDS verifier", kp("txodds-devnet-JCTT.json").publicKey, 0.05, "proofs + memos"],
  ];
  for (const [name, pk, min, why] of rows) {
    const sol = (await conn.getBalance(pk)) / 1e9;
    console.log(`${sol < min ? "LOW " : "ok  "} ${name.padEnd(40)} ${sol.toFixed(3).padStart(8)} SOL  ${(await usdc(conn, pk)).toFixed(0).padStart(7)} mUSDC  ${pk.toBase58()}${sol < min ? `  (${why})` : ""}`);
  }
  process.exit(0);
})();
