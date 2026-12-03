"use client";
// Burner wallet (devnet test money only): a keypair in localStorage, funded with test mUSDC
// from the pm-AMM faucet straight from the browser; the house relay pays every fee.
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const KEY = "accana-burner-v1";
const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";

export function loadBurner(): Keypair {
  const saved = localStorage.getItem(KEY);
  if (saved) {
    try {
      return Keypair.fromSecretKey(bs58.decode(saved));
    } catch {
      /* replace corrupted */
    }
  }
  const kp = Keypair.generate();
  localStorage.setItem(KEY, bs58.encode(kp.secretKey));
  return kp;
}

export function exportBurner(): string {
  return localStorage.getItem(KEY) ?? "";
}

export function importBurner(secret: string): Keypair {
  const kp = Keypair.fromSecretKey(bs58.decode(secret.trim()));
  localStorage.setItem(KEY, bs58.encode(kp.secretKey));
  return kp;
}

/** Test mUSDC: the public faucet first (per-visitor limits), then the house's fallback drip. */
export async function fundBurner(pubkey: string): Promise<{ amount: number; via: string }> {
  try {
    const r = await fetch(FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: pubkey, role: "player" }) });
    const j = await r.json();
    if (r.ok && j.ok) return { amount: Number(j.amount ?? 1000), via: "faucet" };
  } catch {
    /* fall through */
  }
  const r = await fetch("/api/fund", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ user: pubkey }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? "Top-up failed");
  return { amount: j.amount, via: "house" };
}
