/**
 * TxODDS-verified settlement: for each finished EPL fixture we have markets on, prove the full-time
 * result on Solana devnet with a TxODDS score proof (txoracle `validate_stat_v4` against the
 * on-chain daily Merkle root, full-time record = `game_finalised`), then record the outcome as an
 * on-chain memo from our TxODDS wallet. The app reads those memos ("chain is the database") and
 * shows a "Verified by TxODDS" badge.
 *
 *   npx tsx scripts/txodds-verify.ts [--day 2026-12-05] [--base https://accana.vercel.app]
 *
 * Uses TxODDS's example client (tx-on-chain devnet scripts) from TXODDS_DIR (not vendored here):
 * default ~/conductor/workspaces/prediction-solana/san-jose/.context/spikes/txodds/run
 */
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { sameTeam } from "../src/lib/feeds/fair";
import type { StateView } from "../src/lib/state-types";
import { rpcUrl } from "./lib";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = arg("--base", "https://accana.vercel.app");
const DAY = arg("--day", new Date().toISOString().slice(0, 10));
const DIR = process.env.TXODDS_DIR ?? path.join(os.homedir(), "conductor/workspaces/prediction-solana/san-jose/.context/spikes/txodds/run");
const API = "https://txline-dev.txodds.com/api";
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"); // SPL Memo v2
export const MEMO_PREFIX = "accana-txodds";

const auth = JSON.parse(fs.readFileSync(path.join(DIR, "_keys/txline-auth.json"), "utf8"));
const wallet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(DIR, "_keys/devnet-wallet.json"), "utf8"))));
const conn = new Connection(rpcUrl(), "confirmed");
const api = async (p: string) => {
  const r = await fetch(API + p, { headers: { Authorization: `Bearer ${auth.jwt}`, "X-Api-Token": auth.apiToken }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${p} → ${r.status}`);
  return r.json();
};

async function alreadyRecorded(): Promise<Set<string>> {
  const sigs = await conn.getSignaturesForAddress(wallet.publicKey, { limit: 500 });
  return new Set(sigs.map((s) => s.memo ?? "").filter((m) => m.includes(MEMO_PREFIX)).map((m) => m.split("|")[1]));
}

(async () => {
  const state: StateView = await (await fetch(`${BASE}/api/state`)).json();
  const ours = state.fixtures.filter((f) => f.league === "epl" && f.phase === "FT" && f.kickoff.startsWith(DAY) && f.markets.some((m) => !m.kind.startsWith("GW:")));
  const day0 = Date.parse(`${DAY}T00:00:00Z`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sched: any[] = (await api(`/fixtures-schedule?afterTs=${day0 - 86400000}&beforeTs=${day0 + 2 * 86400000}`)).filter((x: any) => x.CompetitionId === 8);
  const done = await alreadyRecorded();
  console.log(`${ours.length} finished EPL fixtures with markets on ${DAY}; ${done.size} already verified`);
  for (const f of ours) {
    if (done.has(f.id)) {
      console.log(`  = ${f.home.short} v ${f.away.short}: already verified`);
      continue;
    }
    const t = sched.find((x) => Math.abs(x.StartTime - Date.parse(f.kickoff)) < 3 * 3600_000 && sameTeam(x.Participant1, f.home.name) && sameTeam(x.Participant2, f.away.name));
    if (!t) {
      console.log(`  ? ${f.home.short} v ${f.away.short}: not in the TxODDS schedule`);
      continue;
    }
    // the full-time record (period 100): only a game_finalised proof may settle full-time markets
    const snap = await api(`/scores/snapshot/${t.FixtureId}?asOf=${Date.now()}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fin = (Array.isArray(snap) ? snap : [snap]).find((r: any) => /game_finalised/.test(r.Action));
    if (!fin) {
      console.log(`  … ${f.home.short} v ${f.away.short}: no game_finalised record yet`);
      continue;
    }
    console.log(`  → ${f.home.short} v ${f.away.short} (TxODDS ${t.FixtureId}, seq ${fin.Seq}): proving…`);
    let out = "";
    try {
      out = execFileSync("npx", ["ts-node", "examples/devnet/scripts/spike15_validate_real.ts"], {
        cwd: DIR,
        env: { ...process.env, FIXTURE_ID: String(t.FixtureId), SEQ: String(fin.Seq), TOKEN_MINT_ADDRESS: "4Zao8ocPhmMgq7PdsYWyxvqySMGx7xb9cMftPMkEokRG", ANCHOR_PROVIDER_URL: rpcUrl(), ANCHOR_WALLET: "_keys/devnet-wallet.json" },
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        timeout: 420_000,
      });
    } catch (e) {
      out = String((e as { stdout?: string }).stdout ?? "");
    }
    const res = (label: string) => {
      const m = out.match(new RegExp(`V4 1X2 ${label} \\(.*?\\): executed and confirmed: result = (true|false) \\(TX: (\\w+)\\)`));
      return m ? { ok: m[1] === "true", tx: m[2] } : null;
    };
    const [h, d, a] = [res("HOME WIN"), res("DRAW"), res("AWAY WIN")];
    if (!h || !d || !a) {
      console.log(`    ✗ proof run incomplete`);
      continue;
    }
    const outcome = h.ok ? "H" : d.ok ? "D" : a.ok ? "A" : "?";
    const proofTx = (h.ok ? h : d.ok ? d : a).tx;
    const memo = `${MEMO_PREFIX}|${f.id}|${t.FixtureId}|${fin.Seq}|${outcome}|${proofTx}`;
    const tx = new Transaction().add(new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: wallet.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo) }));
    const sig = await conn.sendTransaction(tx, [wallet]);
    await conn.confirmTransaction(sig, "confirmed");
    console.log(`    ✓ ${outcome === "H" ? f.home.short + " win" : outcome === "A" ? f.away.short + " win" : "draw"} proven (home ${h.ok}, draw ${d.ok}, away ${a.ok}); proof ${proofTx.slice(0, 12)}…; memo ${sig.slice(0, 12)}…`);
    const ev = path.join(__dirname, "../../docs/evidence/txodds-verified.md");
    if (!fs.existsSync(ev)) fs.writeFileSync(ev, "# TxODDS-verified results (devnet)\n\nEach full-time result proven on Solana devnet with a TxODDS score proof (`validate_stat_v4`, `game_finalised` record) by `scripts/txodds-verify.ts`; recorded as a memo from `JCTTb17t4QK1qmwFoftSnmkWHPvjCw8ZDyFfSCt4W42y`.\n\n| Match | Score (ESPN) | TxODDS fixture / seq | Home | Draw | Away | Proof tx | Memo |\n|---|---|---|---|---|---|---|---|\n");
    fs.appendFileSync(ev, `| ${f.home.short} v ${f.away.short} (${DAY}) | ${f.score.home}–${f.score.away} | ${t.FixtureId} / ${fin.Seq} | ${h.ok} | ${d.ok} | ${a.ok} | [${proofTx.slice(0, 8)}…](https://solscan.io/tx/${proofTx}?cluster=devnet) | [${sig.slice(0, 8)}…](https://solscan.io/tx/${sig}?cluster=devnet) |\n`);
  }
  process.exit(0);
})();
