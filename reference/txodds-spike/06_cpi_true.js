// For each candidate leaf hash: single-leaf V1 payload, empty proofs, event_stat_root = candidate; strategy key1 == 2 (true) and key1 > 5 (false).
const fs = require("fs"); const path = require("path"); const crypto = require("crypto");
const anchor = require("@coral-xyz/anchor");
const { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, Ed25519Program, ComputeBudgetProgram, SYSVAR_INSTRUCTIONS_PUBKEY, sendAndConfirmTransaction } = require("@solana/web3.js");
const L = path.resolve(__dirname, "../../localnet"); const meta = require(L + "/meta.json"); const cands = require(L + "/cands.json");
const idl = require("../examples/devnet/idl/txoracle.json"); const ixCoder = new anchor.BorshInstructionCoder(idl); const types = new anchor.BorshCoder(idl).types;
const load = (f) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(L + "/" + f))));
const wallet = load("wallet.json"), backend = load("fake-backend.json");
const TXO = new PublicKey(meta.TXO), PROBE = new PublicKey(meta.PROBE), PDA = new PublicKey(meta.resolverPda);
const conn = new Connection("http://127.0.0.1:18899", "confirmed");
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const cu = ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 });
async function attempt(w, rootHex, threshold, cmp, label) {
  const payload = { V1: { ts: new anchor.BN(Date.now()), event_stat_root: Array.from(Buffer.from(rootHex, "hex")), fixture_proof: [],
    leaves: [{ stat: { key: 1, value: 2, period: 100 }, stat_proof: [] }], multiproof_hashes: [], leaf_indices: [] } };
  const strategy = { geometric_targets: [], distance_predicate: null, discrete_predicates: [{ Single: { index: 0, predicate: { threshold, comparison: { [cmp]: {} } } } }] };
  const data = ixCoder.encode("validate_stat_v4", { _worker_id: w, payload, strategy });
  const ed = Ed25519Program.createInstructionWithPrivateKey({ privateKey: backend.secretKey, message: crypto.createHash("sha256").update(types.encode("StatValidationPayload", payload)).digest() });
  const [wt] = PublicKey.findProgramAddressSync([Buffer.from("worker_ticket"), PDA.toBuffer(), Buffer.from([1]), u16(w)], TXO);
  const probeIx = new TransactionInstruction({ programId: PROBE, data: Buffer.concat([Buffer.from([meta.bump]), data]), keys: [
    { pubkey: TXO, isSigner: false, isWritable: false }, { pubkey: PDA, isSigner: false, isWritable: true },
    { pubkey: wt, isSigner: false, isWritable: false }, { pubkey: new PublicKey(meta.accts.fixture_ticket_pda), isSigner: false, isWritable: true },
    { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false }] });
  let sig; try { sig = await sendAndConfirmTransaction(conn, new Transaction().add(cu, ed, probeIx), [wallet], { skipPreflight: true }); } catch (e) { sig = e.signature || (e.message.match(/[1-9A-HJ-NP-Za-km-z]{80,90}/) || [])[0]; }
  const t = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  console.log(`\n### worker ${w} ${label}\nerr: ${JSON.stringify(t.meta.err)} returnData: ${JSON.stringify(t.meta.returnData)}`);
  console.log(t.meta.logMessages.filter(l => /probe|Error|AnchorError|Instruction:|return|success|failed/.test(l)).map(l => "  " + l).join("\n"));
  return t.meta.err;
}
(async () => {
  for (const [w, root] of Object.entries(cands)) {
    const err = await attempt(+w, root, 2, "EqualTo", "(value==2, expect TRUE)");
    if (!err) {
      await attempt(+w, root, 5, "GreaterThan", "(value>5, expect FALSE)");
      await attempt(+w, root, 2, "EqualTo", "(repeat validation on same fixture_ticket)");
      break;
    }
  }
  const ft = await conn.getAccountInfo(new PublicKey(meta.accts.fixture_ticket_pda));
  console.log("\nfixture_ticket_pda after:", JSON.stringify(new anchor.BorshAccountsCoder(idl).decode("FixtureTicket", ft.data)));
})();
