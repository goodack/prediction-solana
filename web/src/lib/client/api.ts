"use client";
import { Transaction } from "@solana/web3.js";
import type { AppSigner } from "./signer";
import type { AccaQuote } from "../pricing/acca";
import { track } from "./analytics";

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
  | { kind: "lp_claim" };

/** Build on the server, sign with the user's wallet (guest or connected), relay (the house pays the fee). */
export async function signAndSend(signer: AppSigner, body: BuildBody): Promise<string> {
  try {
    const sig = await buildSignSend(signer, body);
    track(EVENT[body.kind], { ...actionProps(body), sig });
    return sig;
  } catch (e) {
    track("action_failed", { action: body.kind, ...actionProps(body), error: (e as Error).message });
    throw e;
  }
}

const EVENT: Record<BuildBody["kind"], string> = {
  single: "bet_placed",
  acca: "bet_placed",
  claim: "winnings_claimed",
  lp_deposit: "house_deposit",
  lp_withdraw: "house_withdraw",
  lp_claim: "house_fees_claimed",
};

function actionProps(body: BuildBody): Record<string, unknown> {
  switch (body.kind) {
    case "single":
      return { bet_type: "single", market: body.market, side: body.side, stake: body.amount };
    case "acca":
      return { bet_type: "acca", legs: body.quote.legs.length, stake: body.quote.stake / 1e6, odds: body.quote.offeredDecimal, potential_return: body.quote.payout / 1e6 };
    case "claim":
      return { market: body.market };
    case "lp_deposit":
    case "lp_withdraw":
      return { amount: body.amount };
    default:
      return {};
  }
}

async function buildSignSend(signer: AppSigner, body: BuildBody): Promise<string> {
  const built = await post<{ tx: string; meta: unknown; token: string }>("/api/tx/build", { ...body, user: signer.publicKey.toBase58() });
  const tx = await signer.sign(Transaction.from(Buffer.from(built.tx, "base64")));
  const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
  const { sig } = await post<{ sig: string }>("/api/tx/send", { tx: raw, meta: built.meta, token: built.token });
  return sig;
}

export async function quoteAcca(user: string, legs: { market: string; side: 1 | 2 }[], stake: number) {
  return post<{ quote: AccaQuote; sig: string }>("/api/acca/quote", { user, legs, stake });
}

export const txUrl = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;
