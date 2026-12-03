// Prepare a local validator: patch txoracle's backend-admin key to a test key, fabricate tickets for (a) our wallet and (b) the probe PDA.
const fs = require("fs"); const path = require("path");
const anchor = require("@coral-xyz/anchor");
const { Keypair, PublicKey, Connection } = require("@solana/web3.js");
const OUT = path.resolve(__dirname, "../../localnet"); fs.mkdirSync(OUT, { recursive: true });
const idl = require("../examples/devnet/idl/txoracle.json");
const TXO = new PublicKey(idl.address);
const REAL_BACKEND = new PublicKey("Ah5xwzHxRYBBV3BWHDCHdfzQJfBehzGQcc7A9QX1DLUB");
const coder = new anchor.BorshAccountsCoder(idl);
const kp = (f) => { const p = path.join(OUT, f); if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify(Array.from(Keypair.generate().secretKey))); return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p)))); };
const fakeBackend = kp("fake-backend.json"), wallet = kp("wallet.json");
const probeKp = Keypair.fromSecretKey(Uint8Array.from(require("../../cpi-probe/target/deploy/txline_cpi_probe-keypair.json")));
const PROBE = probeKp.publicKey;
const [resolverPda, bump] = PublicKey.findProgramAddressSync([Buffer.from("resolver")], PROBE);
const FIXTURE_ID = 17952170, DOMAIN = 1, WORKER = 7;

// 1. patch binary
const so = Buffer.from(fs.readFileSync(path.resolve(__dirname, "../../bin/txoracle_devnet.so")));
const real = REAL_BACKEND.toBuffer(), fake = fakeBackend.publicKey.toBuffer();
const OFFS = [0, 8, 32, 40, 64, 72, 96, 104];
let sites = 0;
for (let s = 0; s < so.length - 112; s += 4) {
  if (OFFS.every((o, i) => so.compare(real, i * 4, i * 4 + 4, s + o, s + o + 4) === 0)) {
    OFFS.forEach((o, i) => fake.copy(so, s + o, i * 4, i * 4 + 4)); sites++;
  }
}
console.log("patched backend-key sites:", sites);
fs.writeFileSync(path.join(OUT, "txoracle_patched.so"), so);

(async () => {
// 2. fabricated accounts
const accts = {};
const put = (name, pubkey, owner, data, lamports = 10_000_000) => {
  fs.writeFileSync(path.join(OUT, name + ".json"), JSON.stringify({ pubkey: pubkey.toBase58(), account: { lamports, data: [data.toString("base64"), "base64"], owner: owner.toBase58(), executable: false, rentEpoch: 0, space: data.length } }));
  accts[name] = pubkey.toBase58();
};
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
for (const [who, owner] of [["wallet", wallet.publicKey], ["pda", resolverPda]]) {
  const [ft] = PublicKey.findProgramAddressSync([Buffer.from("fixture_ticket"), owner.toBuffer(), u32(FIXTURE_ID)], TXO);
  put(`fixture_ticket_${who}`, ft, TXO, await (coder.encode("FixtureTicket", { owner, fixture_id: FIXTURE_ID, validations_remaining: 1 })));
  const [wt] = PublicKey.findProgramAddressSync([Buffer.from("worker_ticket"), owner.toBuffer(), Buffer.from([DOMAIN]), u16(WORKER)], TXO);
  put(`worker_ticket_${who}`, wt, TXO, await (coder.encode("WorkerTicket", { cached_root: Array(32).fill(7), fixture_id: new anchor.BN(FIXTURE_ID) })));
}
put("resolver_pda_sol", resolverPda, new PublicKey("11111111111111111111111111111111"), Buffer.alloc(0), 2_000_000_000);
put("wallet_sol", wallet.publicKey, new PublicKey("11111111111111111111111111111111"), Buffer.alloc(0), 100_000_000_000);
fs.writeFileSync(path.join(OUT, "meta.json"), JSON.stringify({ TXO: TXO.toBase58(), PROBE: PROBE.toBase58(), resolverPda: resolverPda.toBase58(), bump, FIXTURE_ID, DOMAIN, WORKER, fakeBackend: fakeBackend.publicKey.toBase58(), wallet: wallet.publicKey.toBase58(), accts }, null, 2));
console.log(fs.readFileSync(path.join(OUT, "meta.json"), "utf8"));
})();
