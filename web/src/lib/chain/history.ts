/**
 * On-chain history for the suspension log (/proof): per in-play market, the house's suspension
 * transaction and the users' bets.
 *
 * This needs transaction history, which OrbitFlare's free devnet doesn't serve, so it reads from
 * HISTORY_RPC_URL (default: public devnet). Public devnet allows only ~10 getTransaction calls
 * per 10 s per IP (measured 8 Dec 2026: 0.8/s all pass, 1.5/s cut off after 10), and a full log
 * is ~220 markets / ~1,600 transactions, so:
 * - every call is paced (`Pacer`), never burst;
 * - settled markets' histories are final, so `scripts/proof-snapshot.ts` fetches them once into
 *   `proof-snapshot.json`, and the server only fetches markets newer than the snapshot.
 * No server-only imports: the snapshot script uses this file too.
 */
import { Connection, PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import type { MarketState } from "./pmamm";
import { PUBLIC_DEVNET } from "./rpc-fallback";
import { isLiveKind } from "../live/inplay";

export const LOOKBACK_SECS = 4 * 86_400;

/** One market's on-chain history: the suspension and the users' bets (block times). */
export interface MarketTxs {
  suspend?: { ts: number; sig: string };
  bets: number[];
}

/** In-play markets (goal windows, live "to win") that have stopped trading, within the lookback. */
export function inProofScope(m: MarketState, now: number): boolean {
  const k = m.parsed?.kind ?? "";
  return (k.startsWith("GW:") || isLiveKind(k)) && (m.suspended || m.resolved) && now - m.startTs < LOOKBACK_SECS;
}

/** A market's history can't change once it has been suspended (no bets after) or settled. */
export const historyFinal = (m: MarketState, t: MarketTxs) => m.resolved || !!t.suspend;

export function historyConnection(): Connection {
  const url = process.env.HISTORY_RPC_URL || PUBLIC_DEVNET;
  if (url.includes("mainnet")) throw new Error("refusing mainnet RPC");
  // we pace and back off ourselves; web3's own 429 retries (up to ~15 s) would blow time budgets
  return new Connection(url, { commitment: "confirmed", disableRetryOnRateLimit: true });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Spaces calls per method to `perSec` on average (batches count per item), so there's no burst. */
export class Pacer {
  private next = new Map<string, number>();

  constructor(private readonly perSec: number) {}

  /** Wait for a slot. Throws `OutOfTime` instead of waiting past `deadline` (nothing reserved). */
  async take(key: string, n = 1, deadline = Infinity): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.next.get(key) ?? 0);
    if (at > deadline) throw new OutOfTime();
    this.next.set(key, at + (n * 1000) / this.perSec);
    if (at > now) await sleep(at - now);
  }

  /** After a 429: hold every method for `ms`. */
  backoff(ms: number): void {
    const until = Date.now() + ms;
    for (const k of ["sigs", "tx"]) this.next.set(k, Math.max(until, this.next.get(k) ?? 0));
  }
}

export class OutOfTime extends Error {
  constructor() {
    super("out of time");
  }
}

export const isRateLimited = (e: unknown) => /429|too many requests/i.test(String((e as Error)?.message ?? e));

/** Public devnet's history allowance, with a little headroom. */
export const HISTORY_CALLS_PER_SEC = 0.9;

/**
 * Read and classify one market's last 100 transactions. Throws on 429, if the signature list
 * can't be read, or (`OutOfTime`) if it can't finish by `deadline`. Transactions are fetched one per call: at ~1 call/s batching gains nothing, and
 * web3.js throws away a whole batch if any one item errors (a stray -32015 seen in testing).
 */
export async function fetchMarketTxs(conn: Connection, market: string, pacer: Pacer, deadline = Infinity): Promise<MarketTxs> {
  await pacer.take("sigs", 1, deadline);
  const sigs = await conn.getSignaturesForAddress(new PublicKey(market), { limit: 100 });
  const ok = sigs.filter((s) => !s.err);
  const txs: (ParsedTransactionWithMeta | null)[] = [];
  for (const s of ok) {
    await pacer.take("tx", 1, deadline);
    try {
      txs.push(await conn.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 }));
    } catch (e) {
      if (isRateLimited(e)) throw e;
      txs.push(null); // that one transaction is unreadable: classify the rest
    }
  }
  const out: MarketTxs = { bets: [] };
  txs.forEach((t, i) => {
    const logs = (t?.meta?.logMessages ?? []).join("\n");
    const ts = t?.blockTime ?? ok[i].blockTime ?? 0;
    const house = logs.includes("Instruction: MarketCpi");
    if (house && logs.includes("Instruction: WithdrawLiquidity") && (!out.suspend || ts < out.suspend.ts)) out.suspend = { ts, sig: ok[i].signature };
    if (!house && logs.includes("Instruction: Swap")) out.bets.push(ts);
  });
  return out;
}
