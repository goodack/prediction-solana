// Shared helpers for ops/test scripts (Node only). Keys live in ~/.config/matchday/keys.
import fs from "fs";
import os from "os";
import path from "path";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  createTransferInstruction,
} from "@solana/spl-token";
import { MUSDC, explorerTx } from "../src/lib/chain/config";
import * as P from "../src/lib/chain/pda";
import { send } from "../src/lib/chain/tx";

export const KEYS = path.join(os.homedir(), ".config/matchday/keys");

export function loadEnv() {
  const f = path.join(os.homedir(), ".config/matchday/rpc.env");
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

export function kp(name: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(KEYS, name), "utf8"))));
}

export function rpcUrl(): string {
  loadEnv();
  const url = process.env.RPC ?? (process.env.CLUSTER === "devnet" ? (process.env.ORBITFLARE_DEVNET_URL || process.env.HELIUS_DEVNET_URL!) : "http://127.0.0.1:18899");
  if (url.includes("mainnet")) throw new Error("refusing to run against mainnet");
  return url;
}

export const isLocal = (url: string) => url.includes("127.0.0.1") || url.includes("localhost");

const t0 = Date.now();
export const log = (...a: unknown[]) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`, ...a);
export const link = (sig: string | null | undefined, url: string) => (sig ? explorerTx(sig, url) : "(no-op)");

export async function expectFail(label: string, p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e: unknown) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const err = e as any;
    const s = `${err?.message ?? ""} ${(err?.logs ?? []).join(" ")}`;
    if (!s.includes(code)) throw new Error(`${label}: expected ${code}, got: ${s.slice(0, 600)}`);
    log(`  ✓ rejected as expected: ${label} -> ${code}`);
    return;
  }
  throw new Error(`${label}: expected ${code} but tx succeeded`);
}

export async function airdropLocal(conn: Connection, to: PublicKey, sol: number) {
  const sig = await conn.requestAirdrop(to, sol * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(sig, "confirmed");
}

/** Local fork only: the deployer is the patched mUSDC mint authority. */
export async function mintLocal(conn: Connection, deployer: Keypair, to: PublicKey, amount: bigint) {
  const ata = P.ata(MUSDC, to);
  return send(
    conn,
    [
      createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, ata, to, MUSDC),
      createMintToInstruction(MUSDC, ata, deployer.publicKey, amount),
    ],
    [deployer],
  );
}

export async function transferUsdc(conn: Connection, from: Keypair, to: PublicKey, amount: bigint, payer?: Keypair) {
  const ata = P.ata(MUSDC, to);
  const fee = payer ?? from;
  return send(
    conn,
    [
      createAssociatedTokenAccountIdempotentInstruction(fee.publicKey, ata, to, MUSDC),
      createTransferInstruction(P.ata(MUSDC, from.publicKey), ata, from.publicKey, amount),
    ],
    [fee, from],
    { feePayer: fee },
  );
}

export async function transferSol(conn: Connection, from: Keypair, to: PublicKey, sol: number) {
  return send(conn, [SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports: Math.round(sol * LAMPORTS_PER_SOL) })], [from]);
}

export async function usdc(conn: Connection, owner: PublicKey): Promise<number> {
  const r = await conn.getTokenAccountBalance(P.ata(MUSDC, owner)).catch(() => null);
  return r ? Number(r.value.amount) / 1e6 : 0;
}

export async function tokenUi(conn: Connection, account: PublicKey): Promise<number> {
  const r = await conn.getTokenAccountBalance(account).catch(() => null);
  return r ? Number(r.value.amount) / 1e6 : 0;
}

export async function chainNow(conn: Connection): Promise<number> {
  const slot = await conn.getSlot("confirmed");
  return (await conn.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
}
