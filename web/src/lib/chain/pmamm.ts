/**
 * pm-AMM instruction builders where the signer is the Accana authority PDA (wrapped in
 * `market_cpi`), plus user-side swap builders and market state decoding.
 */
import {
  Connection,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  TransactionInstruction,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { capitalPhi, i80f48ToNumber } from "@pm-amm/sdk/math";
import { METAPLEX_ID, MUSDC, PROTOCOL_DAO } from "./config";
import * as P from "./pda";
import { bn, programs } from "./programs";
import { decodeNameBytes, parseName, type ParsedName } from "./names";

export type SwapDirection = "usdcToYes" | "usdcToNo" | "yesToUsdc" | "noToUsdc" | "yesToNo" | "noToYes";

// ------------------------------------------------------------------ builders (signer = any)

export async function ixInitializeMarket(
  conn: Connection,
  a: { authority: PublicKey; id: bigint; endTs: number; name: string; initialPriceBps: number },
): Promise<TransactionInstruction> {
  const { pm } = programs(conn);
  const market = P.marketPda(a.id);
  const y = P.yesMint(market);
  const n = P.noMint(market);
  return pm.methods
    .initializeMarket(bn(a.id), bn(a.endTs), a.name, a.initialPriceBps)
    .accountsPartial({
      authority: a.authority,
      market,
      collateralMint: MUSDC,
      yesMint: y,
      noMint: n,
      vault: P.marketVault(market),
      yesMetadata: P.metadataPda(y),
      noMetadata: P.metadataPda(n),
      tokenMetadataProgram: METAPLEX_ID,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .instruction();
}

export async function ixDeposit(conn: Connection, signer: PublicKey, market: PublicKey, amount: bigint | number) {
  const { pm } = programs(conn);
  return pm.methods
    .depositLiquidity(bn(amount))
    .accountsPartial({
      signer,
      market,
      collateralMint: MUSDC,
      vault: P.marketVault(market),
      userCollateral: P.ata(MUSDC, signer),
      lpPosition: P.lpPosition(market, signer),
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixWithdraw(conn: Connection, signer: PublicKey, market: PublicKey, shares: bigint) {
  const { pm } = programs(conn);
  return pm.methods
    .withdrawLiquidity(bn(shares))
    .accountsPartial({
      signer,
      market,
      collateralMint: MUSDC,
      yesMint: P.yesMint(market),
      noMint: P.noMint(market),
      lpPosition: P.lpPosition(market, signer),
      userYes: P.ata(P.yesMint(market), signer),
      userNo: P.ata(P.noMint(market), signer),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixSwap(
  conn: Connection,
  a: { signer: PublicKey; market: PublicKey; direction: SwapDirection; amountIn: bigint | number; minOut?: bigint | number; creator: PublicKey },
) {
  const { pm } = programs(conn);
  return pm.methods
    .swap({ [a.direction]: {} }, bn(a.amountIn), bn(a.minOut ?? 0))
    .accountsPartial({
      signer: a.signer,
      market: a.market,
      collateralMint: MUSDC,
      yesMint: P.yesMint(a.market),
      noMint: P.noMint(a.market),
      vault: P.marketVault(a.market),
      userCollateral: P.ata(MUSDC, a.signer),
      userYes: P.ata(P.yesMint(a.market), a.signer),
      userNo: P.ata(P.noMint(a.market), a.signer),
      daoUsdc: P.ata(MUSDC, PROTOCOL_DAO),
      creatorUsdc: a.creator.equals(a.signer) ? null : P.ata(MUSDC, a.creator),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixRedeemPair(conn: Connection, signer: PublicKey, market: PublicKey, amount: bigint) {
  const { pm } = programs(conn);
  return pm.methods
    .redeemPair(bn(amount))
    .accountsPartial({
      signer,
      market,
      collateralMint: MUSDC,
      yesMint: P.yesMint(market),
      noMint: P.noMint(market),
      vault: P.marketVault(market),
      userYes: P.ata(P.yesMint(market), signer),
      userNo: P.ata(P.noMint(market), signer),
      userCollateral: P.ata(MUSDC, signer),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixResolve(conn: Connection, signer: PublicKey, market: PublicKey, side: "yes" | "no") {
  const { pm } = programs(conn);
  return pm.methods.resolveMarket({ [side]: {} }).accountsPartial({ signer, market }).instruction();
}

export async function ixClaimLpResiduals(conn: Connection, signer: PublicKey, market: PublicKey) {
  const { pm } = programs(conn);
  return pm.methods
    .claimLpResiduals()
    .accountsPartial({
      signer,
      market,
      yesMint: P.yesMint(market),
      noMint: P.noMint(market),
      lpPosition: P.lpPosition(market, signer),
      userYes: P.ata(P.yesMint(market), signer),
      userNo: P.ata(P.noMint(market), signer),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixClaimWinnings(conn: Connection, signer: PublicKey, market: PublicKey, amount: bigint | number = 1) {
  const { pm } = programs(conn);
  return pm.methods
    .claimWinnings(bn(amount))
    .accountsPartial({
      signer,
      market,
      collateralMint: MUSDC,
      yesMint: P.yesMint(market),
      noMint: P.noMint(market),
      vault: P.marketVault(market),
      userYes: P.ata(P.yesMint(market), signer),
      userNo: P.ata(P.noMint(market), signer),
      userCollateral: P.ata(MUSDC, signer),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

/** Idempotent YES/NO ATAs for `owner`, rent paid by `payer` (the gas sponsor). */
export function ixOutcomeAtas(payer: PublicKey, owner: PublicKey, market: PublicKey): TransactionInstruction[] {
  return [P.yesMint(market), P.noMint(market)].map((mint) =>
    createAssociatedTokenAccountIdempotentInstruction(payer, P.ata(mint, owner), owner, mint),
  );
}

// ------------------------------------------------------------------ state

export interface MarketState {
  address: string;
  marketId: string;
  authority: string;
  name: string;
  parsed: ParsedName | null;
  startTs: number;
  endTs: number;
  lZero: number;
  reserveYes: number;
  reserveNo: number;
  lastAccrualTs: number;
  totalLpShares: string;
  resolved: boolean;
  winningSide: number; // 0 unresolved, 1 YES, 2 NO
  initialPriceBps: number;
  /** YES probability 0..1 (null when there is no liquidity = suspended/closed). */
  price: number | null;
  /** true when the pool has withdrawn all liquidity (swaps revert). */
  suspended: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function decodeMarket(address: PublicKey, m: any): MarketState {
  const lZero = i80f48ToNumber(m.lZero);
  const endTs = m.endTs.toNumber();
  const lastTs = m.lastAccrualTs.toNumber();
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  const lEff = lZero * Math.sqrt(Math.max(endTs - lastTs, 1));
  const suspended = m.totalLpShares.isZero() || lZero === 0;
  const price = suspended || lEff === 0 ? null : capitalPhi((y - x) / lEff);
  const name = decodeNameBytes(m.name);
  return {
    address: address.toBase58(),
    marketId: m.marketId.toString(),
    authority: m.authority.toBase58(),
    name,
    parsed: parseName(name),
    startTs: m.startTs.toNumber(),
    endTs,
    lZero,
    reserveYes: x,
    reserveNo: y,
    lastAccrualTs: lastTs,
    totalLpShares: m.totalLpShares.toString(),
    resolved: m.resolved,
    winningSide: m.winningSide,
    initialPriceBps: m.initialPriceBps,
    price,
    suspended,
  };
}

export async function fetchMarket(conn: Connection, market: PublicKey): Promise<MarketState | null> {
  const { pm } = programs(conn);
  const m = await pm.account.market.fetchNullable(market);
  return m ? decodeMarket(market, m) : null;
}

/** All pm-AMM markets whose authority is `authority` (our PDA). */
export async function fetchMarketsByAuthority(conn: Connection, authority: PublicKey): Promise<MarketState[]> {
  const { pm } = programs(conn);
  const rows = await pm.account.market.all([{ memcmp: { offset: 8, bytes: authority.toBase58() } }]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((r: any) => decodeMarket(r.publicKey, r.account));
}

export async function fetchLp(conn: Connection, market: PublicKey, owner: PublicKey) {
  const { pm } = programs(conn);
  return pm.account.lpPosition.fetchNullable(P.lpPosition(market, owner));
}
