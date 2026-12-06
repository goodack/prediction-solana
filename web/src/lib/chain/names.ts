import { createHash } from "crypto";

/**
 * Accana pm-AMM market naming. Name = "<eventId>|<kind>|<label>" (≤ 64 bytes). The program
 * uses the part before the first "|" as the fixture key to block same-match acca legs.
 *
 * kinds:
 *   1X2:H | 1X2:D | 1X2:A   match result binaries (YES = that outcome)
 *   OU25                     YES = over 2.5 goals
 *   GW:<openUnixMinute>      in-play goal window (YES = a goal inside the window)
 *   LW:<openUnixMinute>      in-play "To win" segment, US sports (YES = home wins); label "<h>-<a>@<period>"
 */
export type MarketKind = "1X2:H" | "1X2:D" | "1X2:A" | "OU25" | "ML:H" | "ML:A" | "TOT" | `GW:${number}` | `LW:${number}`;

export interface ParsedName {
  eventId: string;
  kind: string;
  label: string;
}

export function marketName(eventId: string, kind: MarketKind, label: string): string {
  let name = `${eventId}|${kind}|${label}`;
  while (Buffer.byteLength(name) > 64) name = name.slice(0, -1);
  return name;
}

export function parseName(name: string): ParsedName | null {
  const parts = name.split("|");
  if (parts.length < 2) return null;
  return { eventId: parts[0], kind: parts[1], label: parts.slice(2).join("|") };
}

/** Deterministic u48 market id, so re-running a create is a harmless no-op (PDA exists). */
export function marketId(eventId: string, kind: string, salt = process.env.ACCANA_MARKET_SALT ?? "v1"): bigint {
  const h = createHash("sha256").update(`accana:${salt}:${eventId}:${kind}`).digest();
  return BigInt(h.readUIntLE(0, 6));
}

export function decodeNameBytes(bytes: number[] | Uint8Array): string {
  const arr = Array.from(bytes);
  const end = arr.indexOf(0);
  return Buffer.from(end >= 0 ? arr.slice(0, end) : arr).toString("utf8");
}
