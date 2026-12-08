import "server-only";
import { Connection, Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { PUBLIC_DEVNET, fetchWithFallback } from "../chain/rpc-fallback";

/**
 * Server-side keys and RPC. On Vercel they come from encrypted env vars; in local dev they fall
 * back to ~/.config/matchday/keys (never in the repo). Devnet only.
 */
function loadKey(envName: string, file: string): Keypair {
  const v = process.env[envName];
  if (v) {
    const t = v.trim();
    return Keypair.fromSecretKey(t.startsWith("[") ? Uint8Array.from(JSON.parse(t)) : bs58.decode(t));
  }
  if (process.env.VERCEL) throw new Error(`${envName} not set`);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const path = require("path") as typeof import("path");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const os = require("os") as typeof import("os");
  const f = path.join(os.homedir(), ".config/matchday/keys", file);
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(f, "utf8"))));
}

function loadRpc(): string {
  if (process.env.RPC_URL) return process.env.RPC_URL;
  if (process.env.VERCEL) throw new Error("RPC_URL not set");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const os = require("os") as typeof import("os");
  const txt = fs.readFileSync(`${os.homedir()}/.config/matchday/rpc.env`, "utf8");
  const m = txt.match(/^ORBITFLARE_DEVNET_URL=(.+)$/m) ?? txt.match(/^HELIUS_DEVNET_URL=(.+)$/m);
  if (!m) throw new Error("no ORBITFLARE_DEVNET_URL or HELIUS_DEVNET_URL");
  return m[1].trim();
}

let cached: { conn: Connection; rpc: string; operator: Keypair; sponsor: Keypair; quoter: Keypair } | null = null;

export function server() {
  if (!cached) {
    const rpc = loadRpc();
    if (rpc.includes("mainnet")) throw new Error("refusing mainnet RPC");
    // 429s from the primary overflow to public devnet (RPC_FALLBACK_URL="" turns that off)
    const fallback = process.env.RPC_FALLBACK_URL ?? PUBLIC_DEVNET;
    if (fallback.includes("mainnet")) throw new Error("refusing mainnet RPC");
    cached = {
      rpc,
      conn: new Connection(rpc, { commitment: "confirmed", fetch: fallback && fallback !== rpc ? fetchWithFallback(fallback) : undefined }),
      operator: loadKey("OPERATOR_KEY", "operator.json"),
      sponsor: loadKey("SPONSOR_KEY", "sponsor.json"),
      quoter: loadKey("QUOTER_KEY", "quoter.json"),
    };
  }
  return cached;
}

export function relaySecret(): string {
  // fail closed: the dev secret only exists in `next dev`
  return process.env.RELAY_SECRET ?? (process.env.NODE_ENV === "development" ? "dev-relay-secret" : "");
}
