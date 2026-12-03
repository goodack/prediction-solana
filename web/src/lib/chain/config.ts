import { PublicKey } from "@solana/web3.js";

export const ACCANA_PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_ACCANA_PROGRAM_ID ?? "Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R",
);
export const PM_AMM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const METAPLEX_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
export const MUSDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
export const PROTOCOL_DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
export const USDC_DECIMALS = 6;
export const U = 1_000_000;

/** Public cluster label used for explorer links. */
export const CLUSTER = process.env.NEXT_PUBLIC_CLUSTER ?? "devnet";

export function explorerTx(sig: string, rpc?: string): string {
  if (rpc && (rpc.includes("127.0.0.1") || rpc.includes("localhost"))) {
    return `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(rpc)}`;
  }
  return `https://solscan.io/tx/${sig}?cluster=devnet`;
}

export function explorerAccount(addr: string): string {
  return `https://solscan.io/account/${addr}?cluster=devnet`;
}
