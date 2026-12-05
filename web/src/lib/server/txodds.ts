import "server-only";
/**
 * TxODDS-verified results, read from the chain: `scripts/txodds-verify.ts` proves each full-time
 * result with a TxODDS score proof on devnet and records it as a memo from our TxODDS wallet
 * ("accana-txodds|<fixtureId>|<txodds id>|<seq>|<H|D|A>|<proof tx>"). Cached 60 s.
 */
import { PublicKey } from "@solana/web3.js";
import { server } from "./env";

export const TXODDS_WALLET = new PublicKey("JCTTb17t4QK1qmwFoftSnmkWHPvjCw8ZDyFfSCt4W42y");
export interface TxoddsProof {
  outcome: "H" | "D" | "A";
  txoddsId: string;
  seq: number;
  proofTx: string;
}

let cache: { at: number; map: Map<string, TxoddsProof> } | null = null;
let loading: Promise<void> | null = null;

/** Verified results by our fixture id (stale-while-revalidate: never blocks a request after the first). */
export async function txoddsProofs(): Promise<Map<string, TxoddsProof>> {
  const load = async () => {
    const sigs = await server().conn.getSignaturesForAddress(TXODDS_WALLET, { limit: 500 });
    const map = new Map<string, TxoddsProof>();
    for (const s of sigs) {
      const m = (s.memo ?? "").match(/accana-txodds\|([^|]+)\|(\d+)\|(\d+)\|([HDA])\|(\w+)/);
      if (m && !map.has(m[1])) map.set(m[1], { txoddsId: m[2], seq: Number(m[3]), outcome: m[4] as TxoddsProof["outcome"], proofTx: m[5] });
    }
    cache = { at: Date.now(), map };
  };
  if (!cache) await (loading ??= load().finally(() => (loading = null))).catch(() => {});
  else if (Date.now() - cache.at > 60_000 && !loading) loading = load().catch(() => {}).finally(() => (loading = null));
  return cache?.map ?? new Map();
}
