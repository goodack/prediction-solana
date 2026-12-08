import "server-only";
import { PublicKey } from "@solana/web3.js";
import { RelayError } from "./relay";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function fail(e: unknown) {
  if (e instanceof RelayError) return json({ error: e.message }, e.status);
  console.error(e);
  const msg = (e as Error)?.message?.slice(0, 200) ?? "error";
  // upstream RPC out of quota or rate-limited: a 503 says "not us, try later" (and alerts read right)
  const upstream = /\b429\b|max usage|rate limit|too many requests/i.test(msg);
  return json({ error: msg }, upstream ? 503 : 500);
}

export function pubkey(v: unknown): PublicKey {
  try {
    return new PublicKey(String(v));
  } catch {
    throw new RelayError("Bad wallet address");
  }
}
