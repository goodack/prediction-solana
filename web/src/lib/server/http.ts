import "server-only";
import { PublicKey } from "@solana/web3.js";
import { RelayError } from "./relay";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function fail(e: unknown) {
  if (e instanceof RelayError) return json({ error: e.message }, e.status);
  console.error(e);
  // Don't echo internals (stack details, parser errors, env problems) to callers.
  return json({ error: e instanceof SyntaxError ? "Bad request" : "Something went wrong: please try again" }, e instanceof SyntaxError ? 400 : 500);
}

export function pubkey(v: unknown): PublicKey {
  try {
    return new PublicKey(String(v));
  } catch {
    throw new RelayError("Bad wallet address");
  }
}
