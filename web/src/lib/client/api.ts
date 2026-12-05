"use client";
import { Transaction } from "@solana/web3.js";
import type { AppSigner } from "./signer";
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
  | { kind: "cashout_acca"; acca: string; expect?: number }
  | { kind: "register"; handle: string; adult: boolean }
  | { kind: "rename"; handle: string }
  | { kind: "sweep"; to: string };

/** Build on the server, sign with the user's wallet (guest or connected), relay (the house pays the fee). */
export async function signAndSend(signer: AppSigner, body: BuildBody): Promise<string> {
  const built = await post<{ tx: string; meta: unknown; token: string }>("/api/tx/build", { ...body, user: signer.publicKey.toBase58() });
  const tx = await signer.sign(Transaction.from(Buffer.from(built.tx, "base64")));
  const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
  const { sig } = await post<{ sig: string }>("/api/tx/send", { tx: raw, meta: built.meta, token: built.token });
  return sig;
}

export async function quoteAcca(user: string, legs: { market: string; side: 1 | 2 }[], stake: number) {
  return post<{ quote: AccaQuote; sig: string }>("/api/acca/quote", { user, legs, stake });
}

export interface SingleRoute {
  route: { tag: "Accana" | "Polymarket depth" | "Best of both"; best: "accana" | "polymarket"; odds: number; accanaOdds: number | null; polyOdds: number | null } | null;
  depth: number | null;
  quote?: AccaQuote;
  sig?: string;
}

/** Liquidity router: best price for this stake (our market vs Polymarket's book) + a signed ticket if Polymarket wins. */
export async function quoteSingle(user: string, market: string, side: "yes" | "no", amount: number) {
  return post<SingleRoute>("/api/single/quote", { user, market, side, amount });
}

export const txUrl = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;
