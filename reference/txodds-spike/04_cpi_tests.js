// Localnet CPI tests against the (key-patched) TxLINE txoracle devnet binary.
const fs = require("fs"); const path = require("path"); const crypto = require("crypto");
const anchor = require("@coral-xyz/anchor");
const { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, Ed25519Program, ComputeBudgetProgram, SYSVAR_INSTRUCTIONS_PUBKEY, SystemProgram, sendAndConfirmTransaction } = require("@solana/web3.js");
const L = path.resolve(__dirname, "../../localnet");
const meta = require(L + "/meta.json");
const idl = require("../examples/devnet/idl/txoracle.json");
const ixCoder = new anchor.BorshInstructionCoder(idl);
const typesCoder = new anchor.BorshCoder(idl).types;
const load = (f) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(L + "/" + f))));
const wallet = load("wallet.json"), fakeBackend = load("fake-backend.json"), imposter = Keypair.generate();
const TXO = new PublicKey(meta.TXO), PROBE = new PublicKey(meta.PROBE), PDA = new PublicKey(meta.resolverPda);
const conn = new Connection("http://127.0.0.1:18899", "confirmed");
const A = meta.accts;

// A V1 stat payload (structurally valid, proofs are dummies -> expect `false`, not an error)
const payload = { V1: { ts: new anchor.BN(Date.now()), event_stat_root: Array(32).fill(1),
  fixture_proof: [{ hash: Array(32).fill(2), is_right_sibling: false }],
  leaves: [ { stat: { key: 1, value: 2, period: 100 }, stat_proof: [{ hash: Array(32).fill(3), is_right_sibling: true }] },
            { stat: { key: 2, value: 1, period: 100 }, stat_proof: [{ hash: Array(32).fill(4), is_right_sibling: true }] } ],
  multiproof_hashes: [], leaf_indices: [] } };
const strategy = { geometric_targets: [], distance_predicate: null,
  discrete_predicates: [{ Binary: { index_a: 0, index_b: 1, op: { Subtract: {} }, predicate: { threshold: 0, comparison: { GreaterThan: {} } } } }] };
const ixData = ixCoder.encode("validate_stat_v4", { _worker_id: meta.WORKER, payload, strategy });
const msgHash = crypto.createHash("sha256").update(typesCoder.encode("StatValidationPayload", payload)).digest();
const edIx = (signer) => Ed25519Program.createInstructionWithPrivateKey({ privateKey: signer.secretKey, message: msgHash });
const cu = ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 });

const topLevel = () => new TransactionInstruction({ programId: TXO, data: ixData, keys: [
  { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
  { pubkey: new PublicKey(A.worker_ticket_wallet), isSigner: false, isWritable: false },
  { pubkey: new PublicKey(A.fixture_ticket_wallet), isSigner: false, isWritable: true },
  { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false } ] });
const viaProbe = (data = ixData, keys) => new TransactionInstruction({ programId: PROBE, data: Buffer.concat([Buffer.from([meta.bump]), data]), keys: [
  { pubkey: TXO, isSigner: false, isWritable: false },
  ...(keys || [
    { pubkey: PDA, isSigner: false, isWritable: true },
    { pubkey: new PublicKey(A.worker_ticket_pda), isSigner: false, isWritable: false },
    { pubkey: new PublicKey(A.fixture_ticket_pda), isSigner: false, isWritable: true },
    { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false } ]) ] });

async function run(label, ixs) {
  const tx = new Transaction().add(...ixs);
  try {
    const sig = await sendAndConfirmTransaction(conn, tx, [wallet], { skipPreflight: true, commitment: "confirmed" });
    const t = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    report(label, t.meta.err, t.meta.logMessages, t.meta.returnData);
  } catch (e) {
    const sig = e.signature || (e.message.match(/[1-9A-HJ-NP-Za-km-z]{80,90}/) || [])[0];
    const t = sig && await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    report(label, t?.meta?.err ?? e.message, t?.meta?.logMessages, t?.meta?.returnData);
  }
}
function report(label, err, logs = [], rd) {
  console.log(`\n### ${label}\nerr: ${JSON.stringify(err)}\nreturnData: ${rd ? JSON.stringify(rd) : "none"}`);
  console.log((logs || []).filter(l => !/consumed|Program ComputeBudget|Ed25519SigVerify/.test(l)).map(l => "  " + l).join("\n"));
}
(async () => {
  await run("T1 top-level validate_stat_v4, Ed25519 by (patched) backend key", [cu, edIx(fakeBackend), topLevel()]);
  await run("T2 CPI via probe (PDA user), Ed25519 by backend key immediately before probe ix", [cu, edIx(fakeBackend), viaProbe()]);
  await run("T3 CPI via probe, SAME fixture_ticket again (validations_remaining was 1)", [cu, edIx(fakeBackend), viaProbe()]);
  await run("T4 CPI via probe, Ed25519 signed by an imposter key", [cu, edIx(imposter), viaProbe()]);
  await run("T5 CPI via probe, no Ed25519 instruction", [cu, viaProbe()]);
  // T6: validate_fixture_for_tree via CPI with PDA as payer (dummy proof; expect a proof/root error, not a signer/CPI error)
  const day = Math.floor(Date.now() / 86400000);
  const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
  const [roots] = PublicKey.findProgramAddressSync([Buffer.from("daily_scores_roots"), u16(day)], TXO);
  const [wt2] = PublicKey.findProgramAddressSync([Buffer.from("worker_ticket"), PDA.toBuffer(), Buffer.from([1]), u16(9)], TXO);
  const vfft = ixCoder.encode("validate_fixture_for_tree", { payload: { ts: new anchor.BN(Date.now()), domain: 1, worker_id: 9,
    summary: { fixture_id: new anchor.BN(meta.FIXTURE_ID), update_stats: { update_count: 1, min_timestamp: new anchor.BN(0), max_timestamp: new anchor.BN(0) }, sub_tree_root: Array(32).fill(5) },
    main_tree_proof: [] } });
  await run("T6 CPI validate_fixture_for_tree with PDA payer (root account absent on localnet)", [cu, viaProbe(vfft, [
    { pubkey: PDA, isSigner: false, isWritable: true }, { pubkey: wt2, isSigner: false, isWritable: true },
    { pubkey: roots, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }])]);
  const ft = await conn.getAccountInfo(new PublicKey(A.fixture_ticket_pda));
  console.log("\nfixture_ticket_pda after tests:", ft ? JSON.stringify(new anchor.BorshAccountsCoder(idl).decode("FixtureTicket", ft.data)) : "CLOSED");
})();
