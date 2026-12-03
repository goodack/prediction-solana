// Task 3 evidence: read real devnet pm-AMM Market accounts with the SAME raw layout
// the on-chain acca program uses (owner + discriminator + byte offsets), and
// cross-check against Anchor's IDL decoder.
import { Connection, PublicKey } from "@solana/web3.js";
import { BorshAccountsCoder } from "@anchor-lang/core";
import bs58 from "bs58";
import fs from "fs";

const PM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const DISC = Buffer.from([219, 190, 213, 55, 0, 227, 198, 154]);
const rpc = process.env.RPC ?? "https://api.devnet.solana.com";
const c = new Connection(rpc, "confirmed");
const idl = JSON.parse(fs.readFileSync("idls/pm_amm.json", "utf8"));
const coder = new BorshAccountsCoder(idl);

const accs = await c.getProgramAccounts(PM, {
  filters: [{ dataSize: 443 }, { memcmp: { offset: 0, bytes: bs58.encode(DISC) } }],
});
console.log(`rpc=${rpc} pm-AMM Market accounts (dataSize=443 + discriminator): ${accs.length}`);
let resolved = 0, mismatches = 0;
const rows: any[] = [];
for (const { pubkey, account } of accs) {
  const d = account.data;
  const raw = {
    authority: new PublicKey(d.subarray(8, 40)).toBase58(),
    end_ts: Number(d.readBigInt64LE(184)),
    resolved: d[312] !== 0,
    winning_side: d[313],
    name: d.subarray(315, 379).toString("utf8").replace(/\0+$/, ""),
  };
  const dec: any = coder.decode("Market", d);
  if (dec.resolved !== raw.resolved || dec.winning_side !== raw.winning_side ||
      dec.end_ts.toNumber() !== raw.end_ts || dec.authority.toBase58() !== raw.authority) mismatches++;
  if (raw.resolved) resolved++;
  rows.push({ market: pubkey.toBase58(), owner: account.owner.toBase58(), ...raw });
}
console.log(`resolved=${resolved} raw-vs-IDL mismatches=${mismatches}`);
console.log(JSON.stringify(rows.filter(r => r.resolved).slice(0, 3), null, 1));
console.log(JSON.stringify(rows.filter(r => !r.resolved).slice(0, 2), null, 1));
