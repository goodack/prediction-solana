import "server-only";
import { PublicKey } from "@solana/web3.js";
import { RelayError } from "./relay";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function fail(e: unknown) {
  if (e instanceof RelayError) return json({ error: e.message }, e.status);
  console.error(e);
  return json({ error: (e as Error)?.message?.slice(0, 200) ?? "error" }, 500);
}

export function pubkey(v: unknown): PublicKey {
  try {
    return new PublicKey(String(v));
  } catch {
    throw new RelayError("Bad wallet address");
  }
}
