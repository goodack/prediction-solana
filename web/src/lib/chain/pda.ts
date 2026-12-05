import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { ACCANA_PROGRAM_ID, METAPLEX_ID, MUSDC, PM_AMM_ID } from "./config";

const pda = (seeds: (Buffer | Uint8Array)[], prog: PublicKey) => PublicKey.findProgramAddressSync(seeds, prog)[0];
const u64le = (n: bigint | number) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};

// ---- Accana
export const poolPda = () => pda([Buffer.from("pool")], ACCANA_PROGRAM_ID);
export const authorityPda = () => pda([Buffer.from("authority")], ACCANA_PROGRAM_ID);
export const vaultAta = () => getAssociatedTokenAddressSync(MUSDC, authorityPda(), true);
export const lpPda = (owner: PublicKey) => pda([Buffer.from("lp"), owner.toBuffer()], ACCANA_PROGRAM_ID);
export const epochPda = (epoch: bigint | number) => pda([Buffer.from("epoch"), u64le(epoch)], ACCANA_PROGRAM_ID);
export const recordPda = (market: PublicKey) => pda([Buffer.from("mkt"), market.toBuffer()], ACCANA_PROGRAM_ID);
export const closedPda = (market: PublicKey) => pda([Buffer.from("closed"), market.toBuffer()], ACCANA_PROGRAM_ID);
export const profilePda = (owner: PublicKey) => pda([Buffer.from("profile"), owner.toBuffer()], ACCANA_PROGRAM_ID);
export const handlePda = (handle: string) => pda([Buffer.from("handle"), Buffer.from(handle)], ACCANA_PROGRAM_ID);
export const accaPda = (owner: PublicKey, nonce: bigint | number) =>
  pda([Buffer.from("acca"), owner.toBuffer(), u64le(nonce)], ACCANA_PROGRAM_ID);

// ---- pm-AMM
export const marketPda = (id: bigint | number) => pda([Buffer.from("market"), u64le(id)], PM_AMM_ID);
export const yesMint = (market: PublicKey) => pda([Buffer.from("yes_mint"), market.toBuffer()], PM_AMM_ID);
export const noMint = (market: PublicKey) => pda([Buffer.from("no_mint"), market.toBuffer()], PM_AMM_ID);
export const marketVault = (market: PublicKey) => pda([Buffer.from("vault"), market.toBuffer()], PM_AMM_ID);
export const lpPosition = (market: PublicKey, owner: PublicKey) =>
  pda([Buffer.from("lp"), market.toBuffer(), owner.toBuffer()], PM_AMM_ID);
export const metadataPda = (mint: PublicKey) =>
  pda([Buffer.from("metadata"), METAPLEX_ID.toBuffer(), mint.toBuffer()], METAPLEX_ID);

export const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);
