const fs = require("fs"); const path = require("path"); const crypto = require("crypto");
const anchor = require("@coral-xyz/anchor");
const { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, Ed25519Program, ComputeBudgetProgram, SYSVAR_INSTRUCTIONS_PUBKEY } = require("@solana/web3.js");
const L = path.resolve(__dirname, "../../localnet"); const meta = require(L + "/meta.json"); const cands = require(L + "/cands.json");
const idl = require("../examples/devnet/idl/txoracle.json"); const ixCoder = new anchor.BorshInstructionCoder(idl); const types = new anchor.BorshCoder(idl).types;
const load = (f) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(L + "/" + f))));
const wallet = load("wallet.json"), backend = load("fake-backend.json");
const TXO = new PublicKey(meta.TXO), PROBE = new PublicKey(meta.PROBE), PDA = new PublicKey(meta.resolverPda);
const conn = new Connection("http://127.0.0.1:18899", "confirmed");
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const w = 10, root = cands[10];
async function sim(proof, key = 1) {
  const payload = { V1: { ts: new anchor.BN(Date.now()), event_stat_root: Array.from(Buffer.from(root, "hex")), fixture_proof: [],
    leaves: [{ stat: { key, value: 2, period: 100 }, stat_proof: proof }], multiproof_hashes: [], leaf_indices: [] } };
  const strategy = { geometric_targets: [], distance_predicate: null, discrete_predicates: [{ Single: { index: 0, predicate: { threshold: 2, comparison: { EqualTo: {} } } } }] };
  const data = ixCoder.encode("validate_stat_v4", { _worker_id: w, payload, strategy });
  const ed = Ed25519Program.createInstructionWithPrivateKey({ privateKey: backend.secretKey, message: crypto.createHash("sha256").update(types.encode("StatValidationPayload", payload)).digest() });
  const [wt] = PublicKey.findProgramAddressSync([Buffer.from("worker_ticket"), PDA.toBuffer(), Buffer.from([1]), u16(w)], TXO);
  const ix = new TransactionInstruction({ programId: PROBE, data: Buffer.concat([Buffer.from([meta.bump]), data]), keys: [
    { pubkey: TXO, isSigner: false, isWritable: false }, { pubkey: PDA, isSigner: false, isWritable: true }, { pubkey: wt, isSigner: false, isWritable: false },
    { pubkey: new PublicKey(meta.accts.fixture_ticket_pda), isSigner: false, isWritable: true }, { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false }] });
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ed, ix);
  tx.feePayer = wallet.publicKey; tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash; tx.sign(wallet);
  const r = await conn.simulateTransaction(tx);
  const e = (r.value.logs || []).find(l => l.includes("Error Code")) || JSON.stringify(r.value.err);
  return e.replace(/.*Error Code: (\w+).*/, "$1");
}
const node = (right) => ({ hash: Array(32).fill(9), is_right_sibling: right });
(async () => {
  const seen = {};
  for (let d = 1; d <= 16; d++) for (const idxName of ["idx=key", "idx=key-1", "allTrue", "allFalse"]) {
    const key = 1; const idx = idxName === "idx=key" ? key : key - 1;
    const proof = Array.from({ length: d }, (_, i) => node(idxName === "allTrue" ? true : idxName === "allFalse" ? false : ((idx >> i) & 1) === 0));
    const e = await sim(proof); const k = `${e}`; seen[k] = seen[k] || []; seen[k].push(`d${d}/${idxName}`);
  }
  console.log(JSON.stringify(seen, null, 1));
})();
