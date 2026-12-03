// Inject worker tickets (PDA owner, domain 1) whose cached_root = candidate leaf-hash of a single ScoreStat.
const fs = require("fs"); const path = require("path"); const crypto = require("crypto");
const anchor = require("@coral-xyz/anchor"); const { PublicKey } = require("@solana/web3.js");
const { keccak_256 } = require("@noble/hashes/sha3");
const L = path.resolve(__dirname, "../../localnet"); const meta = require(L + "/meta.json");
const idl = require("../examples/devnet/idl/txoracle.json"); const coder = new anchor.BorshAccountsCoder(idl);
const TXO = new PublicKey(meta.TXO), PDA = new PublicKey(meta.resolverPda);
const stat = Buffer.alloc(12); stat.writeUInt32LE(1, 0); stat.writeInt32LE(2, 4); stat.writeInt32LE(100, 8);
const sha = (b) => crypto.createHash("sha256").update(b).digest();
const cands = { 10: sha(stat), 11: sha(Buffer.concat([Buffer.from([0]), stat])), 12: sha(sha(stat)), 13: Buffer.from(keccak_256(stat)) };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
(async () => {
  for (const [w, root] of Object.entries(cands)) {
    const [wt] = PublicKey.findProgramAddressSync([Buffer.from("worker_ticket"), PDA.toBuffer(), Buffer.from([1]), u16(+w)], TXO);
    const data = await coder.encode("WorkerTicket", { cached_root: Array.from(root), fixture_id: new anchor.BN(meta.FIXTURE_ID) });
    fs.writeFileSync(`${L}/accounts/worker_cand_${w}.json`, JSON.stringify({ pubkey: wt.toBase58(), account: { lamports: 10_000_000, data: [data.toString("base64"), "base64"], owner: TXO.toBase58(), executable: false, rentEpoch: 0, space: data.length } }));
    console.log(w, wt.toBase58(), root.toString("hex"));
  }
  fs.writeFileSync(`${L}/cands.json`, JSON.stringify(Object.fromEntries(Object.entries(cands).map(([k, v]) => [k, v.toString("hex")]))));
})();
