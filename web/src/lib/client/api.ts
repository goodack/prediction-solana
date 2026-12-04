"use client";
import { Keypair, Transaction } from "@solana/web3.js";
import type { AccaQuote } from "../pricing/acca";

export class ApiError extends Error {}

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "Network error" }));
  if (!r.ok) throw new ApiError(j.error ?? `Request failed (${r.status})`);
  return j as T;
}

type BuildBody =
  | { kind: "single"; market: string; side: "yes" | "no"; amount: number }
  | { kind: "claim"; market: string }
  | { kind: "acca"; quote: AccaQuote; sig: string }
  | { kind: "lp_deposit" | "lp_withdraw"; amount: number }
  | { kind: "lp_claim" }
  | { kind: "cashout_single"; market: string; side: "yes" | "no"; expect?: number }
  | { kind: "cashout_acca"; acca: string; expect?: number };

/** Build on the server, sign with the burner, relay (the house pays the fee). */
export async function signAndSend(burner: Keypair, body: BuildBody): Promise<string> {
  const built = await post<{ tx: string; meta: unknown; token: string }>("/api/tx/build", { ...body, user: burner.publicKey.toBase58() });
  const tx = Transaction.from(Buffer.from(built.tx, "base64"));
  tx.partialSign(burner);
  const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
  const { sig } = await post<{ sig: string }>("/api/tx/send", { tx: raw, meta: built.meta, token: built.token });
  return sig;
}

export async function quoteAcca(user: string, legs: { market: string; side: 1 | 2 }[], stake: number) {
  return post<{ quote: AccaQuote; sig: string }>("/api/acca/quote", { user, legs, stake });
}

export const txUrl = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;
