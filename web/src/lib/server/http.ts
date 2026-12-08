import "server-only";
import { PublicKey } from "@solana/web3.js";
import { RelayError } from "./relay";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function fail(e: unknown) {
  if (e instanceof RelayError) return json({ error: e.message }, e.status);
  console.error(e);
  const msg = (e as Error)?.message ?? "";
  // Don't echo internals (stack details, parser errors, env problems) to callers; the log has them.
  if (e instanceof SyntaxError) return json({ error: "Bad request" }, 400);
  // upstream RPC out of quota or rate-limited: a 503 says "not us, try later" (and alerts read right)
  if (/\b429\b|max usage|rate limit|too many requests/i.test(msg)) return json({ error: "Busy right now: please try again in a moment" }, 503);
  return json({ error: "Something went wrong: please try again" }, 500);
}

export function pubkey(v: unknown): PublicKey {
  try {
    return new PublicKey(String(v));
  } catch {
    throw new RelayError("Bad wallet address");
  }
}
