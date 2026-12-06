/** Blink smoke test: POST the Solana Action as a wallet, sign the returned tx, send it, confirm the ticket. */
import fs from "fs";
import os from "os";
import path from "path";
import { Connection, Keypair, Transaction } from "@solana/web3.js";
import { rpcUrl } from "./lib";
const base = process.argv[2] ?? "https://accana.vercel.app";
const id = process.argv[3];
const persona = process.argv[4] ?? "singles";
(async () => {
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/matchday/keys/synth", `${persona}.json`), "utf8"))));
  const get = await (await fetch(`${base}/api/actions/acca/${id}`)).json();
  console.log(`GET: "${get.title}" · ${get.links.actions.map((a: { label: string }) => a.label).join(" / ")} · disabled=${!!get.disabled}`);
  const res = await fetch(`${base}/api/actions/acca/${id}?amount=2`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: kp.publicKey.toBase58() }) });
  const post = await res.json();
  if (get.disabled) {
    // matches started or the bet settled: the Action must refuse (no transaction)
    const ok = res.status === 409 && !post.transaction;
    console.log(`${ok ? "✓" : "✗"} not backable any more → POST ${res.status}: ${post.message}`);
    process.exit(ok ? 0 : 1);
  }
  if (!res.ok) throw new Error(`POST ${res.status}: ${post.message}`);
  console.log(`POST: ${post.message}`);
  const tx = Transaction.from(Buffer.from(post.transaction, "base64"));
  tx.partialSign(kp); // what the wallet does
  const conn = new Connection(rpcUrl(), "confirmed");
  const sig = await conn.sendRawTransaction(tx.serialize());
  await conn.confirmTransaction(sig, "confirmed");
  console.log(`✓ sent by the wallet, confirmed on devnet: ${sig}`);
  process.exit(0);
})().catch((e) => {
  console.error("✗", e.message);
  process.exit(1);
});
