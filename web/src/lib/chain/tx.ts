import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

export const CU_HEAVY = 1_400_000;

export function withBudget(ixs: TransactionInstruction[], units = CU_HEAVY, microLamports = 0): TransactionInstruction[] {
  const pre = [ComputeBudgetProgram.setComputeUnitLimit({ units })];
  if (microLamports > 0) pre.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports }));
  return [...pre, ...ixs];
}

export async function buildTx(conn: Connection, feePayer: PublicKey, ixs: TransactionInstruction[], units = CU_HEAVY) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer, blockhash, lastValidBlockHeight }).add(...withBudget(ixs, units));
  return tx;
}

export class TxError extends Error {
  logs: string[];
  constructor(msg: string, logs: string[] = []) {
    super(msg);
    this.logs = logs;
  }
}

/**
 * Wait for a signature over plain HTTP (getSignatureStatuses) until it's confirmed, fails, or its
 * blockhash expires. web3.js' confirmTransaction listens on a websocket, and OrbitFlare's free
 * devnet refuses websockets (429), so every confirm hung until block-height expiry and bets,
 * top-ups and loop txs timed out even when they had landed. HTTP calls also get the 429 fallback.
 */
export async function confirmByPolling(
  conn: Pick<Connection, "getSignatureStatuses" | "getBlockHeight">,
  sig: string,
  lastValidBlockHeight: number,
  intervalMs = 700,
): Promise<{ err: unknown }> {
  for (let i = 1; ; i++) {
    const s = (await conn.getSignatureStatuses([sig])).value[0];
    if (s?.err) return { err: s.err };
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { err: null };
    // check expiry every few polls (one extra call); a last status look covers a landing in the final blocks
    if (i % 4 === 0 && (await conn.getBlockHeight("confirmed")) > lastValidBlockHeight) {
      const last = (await conn.getSignatureStatuses([sig])).value[0];
      if (last?.err) return { err: last.err };
      if (last && last.confirmationStatus !== "processed") return { err: null };
      // no "expired" in the text: the relay maps /expired/ to "Market closed"
      throw new TxError("Not confirmed in time: please try again");
    }
    await sleep(intervalMs);
  }
}

/** Send a signed tx and wait for confirmation; throws TxError with logs on failure. */
export async function sendSigned(conn: Connection, tx: Transaction): Promise<string> {
  // A tx rebuilt from bytes has no lastValidBlockHeight: a blockhash lives ~150 blocks.
  if (!tx.lastValidBlockHeight) tx.lastValidBlockHeight = (await conn.getBlockHeight("confirmed")) + 140;
  const raw = tx.serialize();
  let sig: string;
  try {
    sig = await conn.sendRawTransaction(raw, { skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 3 });
  } catch (e: unknown) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const err = e as any;
    const logs: string[] = err?.logs ?? (typeof err?.getLogs === "function" ? await err.getLogs(conn).catch(() => []) : []);
    throw new TxError(errorSummary(err?.message ?? String(e), logs), logs);
  }
  const res = await confirmByPolling(conn, sig, tx.lastValidBlockHeight!);
  if (res.err) {
    const t = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null);
    const logs = t?.meta?.logMessages ?? [];
    throw new TxError(errorSummary(JSON.stringify(res.err), logs), logs);
  }
  return sig;
}

export async function send(
  conn: Connection,
  ixs: TransactionInstruction[],
  signers: Keypair[],
  opts: { feePayer?: Keypair; units?: number } = {},
): Promise<string> {
  const payer = opts.feePayer ?? signers[0];
  const tx = await buildTx(conn, payer.publicKey, ixs, opts.units);
  const uniq = [payer, ...signers.filter((s) => !s.publicKey.equals(payer.publicKey))];
  tx.sign(...uniq);
  return sendSigned(conn, tx);
}

/** Pull the most useful line out of program logs ("Error Code: X. Error Message: Y"). */
export function errorSummary(msg: string, logs: string[]): string {
  const line = logs.find((l) => l.includes("Error Code:")) ?? logs.find((l) => l.includes("failed:")) ?? "";
  const m = line.match(/Error Code: (\w+)/);
  return m ? `${m[1]}: ${msg.slice(0, 200)}` : `${msg.slice(0, 300)}${line ? " | " + line : ""}`;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
