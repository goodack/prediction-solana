/** Accana program instruction builders + account fetchers. */
import { Connection, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { MUSDC, PM_AMM_ID } from "./config";
import * as P from "./pda";
import { bn, programs } from "./programs";

export interface PoolConfig {
  operator: PublicKey;
  quoter: PublicKey;
  maxLegs: number;
  ticketCapBps: number;
  totalCapBps: number;
  drawdownBps: number;
  epochIntervalSecs: number;
}

export async function ixInitializePool(conn: Connection, admin: PublicKey, c: PoolConfig) {
  const { accana } = programs(conn);
  return accana.methods
    .initializePool(c.operator, c.quoter, c.maxLegs, c.ticketCapBps, c.totalCapBps, c.drawdownBps, bn(c.epochIntervalSecs))
    .accountsPartial({
      admin,
      pool: P.poolPda(),
      authority: P.authorityPda(),
      mint: MUSDC,
      vault: P.vaultAta(),
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixSetConfig(conn: Connection, admin: PublicKey, c: PoolConfig & { paused: boolean }) {
  const { accana } = programs(conn);
  return accana.methods
    .setConfig(c.operator, c.quoter, c.maxLegs, c.ticketCapBps, c.totalCapBps, c.drawdownBps, bn(c.epochIntervalSecs), c.paused)
    .accountsPartial({ admin, pool: P.poolPda() })
    .instruction();
}

export async function ixKillSwitch(conn: Connection, operator: PublicKey) {
  const { accana } = programs(conn);
  return accana.methods.killSwitch().accountsPartial({ operator, pool: P.poolPda() }).instruction();
}

export async function ixFundReserve(conn: Connection, funder: PublicKey, amount: bigint | number) {
  const { accana } = programs(conn);
  return accana.methods
    .fundReserve(bn(amount))
    .accountsPartial({ funder, pool: P.poolPda(), vault: P.vaultAta(), funderToken: P.ata(MUSDC, funder), tokenProgram: TOKEN_PROGRAM_ID })
    .instruction();
}

export async function ixLpDeposit(conn: Connection, user: PublicKey, payer: PublicKey, amount: bigint | number) {
  const { accana } = programs(conn);
  return accana.methods
    .lpDeposit(bn(amount))
    .accountsPartial({
      user,
      payer,
      pool: P.poolPda(),
      lp: P.lpPda(user),
      vault: P.vaultAta(),
      userToken: P.ata(MUSDC, user),
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixLpWithdraw(conn: Connection, user: PublicKey, shares: bigint) {
  const { accana } = programs(conn);
  return accana.methods.lpWithdraw(bn(shares)).accountsPartial({ user, pool: P.poolPda(), lp: P.lpPda(user) }).instruction();
}

export async function ixLpSettle(conn: Connection, owner: PublicKey, epoch: bigint | number) {
  const { accana } = programs(conn);
  return accana.methods.lpSettle().accountsPartial({ lp: P.lpPda(owner), epochRecord: P.epochPda(epoch) }).instruction();
}

export async function ixLpClaim(conn: Connection, user: PublicKey) {
  const { accana } = programs(conn);
  return accana.methods
    .lpClaim()
    .accountsPartial({
      user,
      pool: P.poolPda(),
      authority: P.authorityPda(),
      lp: P.lpPda(user),
      vault: P.vaultAta(),
      userToken: P.ata(MUSDC, user),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixProcessEpoch(conn: Connection, operator: PublicKey, epoch: bigint | number) {
  const { accana } = programs(conn);
  return accana.methods
    .processEpoch()
    .accountsPartial({ operator, pool: P.poolPda(), vault: P.vaultAta(), epochRecord: P.epochPda(epoch), systemProgram: SystemProgram.programId })
    .instruction();
}

export async function ixMigratePool(conn: Connection, admin: PublicKey) {
  const { accana } = programs(conn);
  return accana.methods.migratePool().accountsPartial({ admin, pool: P.poolPda(), systemProgram: SystemProgram.programId }).instruction();
}

export async function ixTrackMarket(conn: Connection, operator: PublicKey, market: PublicKey) {
  const { accana } = programs(conn);
  return accana.methods
    .trackMarket()
    .accountsPartial({ operator, pool: P.poolPda(), market, record: P.recordPda(market), systemProgram: SystemProgram.programId })
    .instruction();
}

/** The market's cost-basis record if it exists (markets created before tracking have none). */
export async function recordIfExists(conn: Connection, market: PublicKey): Promise<PublicKey | null> {
  const r = P.recordPda(market);
  return (await conn.getAccountInfo(r)) ? r : null;
}

/** Wrap a pm-AMM instruction (built with signer/authority = authority PDA) in market_cpi. */
export async function wrapMarketCpi(conn: Connection, operator: PublicKey, inner: TransactionInstruction, record: PublicKey | null = null) {
  if (!inner.programId.equals(PM_AMM_ID)) throw new Error("market_cpi only forwards pm-AMM instructions");
  const { accana } = programs(conn);
  const authority = P.authorityPda();
  const ix: TransactionInstruction = await accana.methods
    .marketCpi(Buffer.from(inner.data))
    .accountsPartial({ operator, pool: P.poolPda(), authority, pmAmmProgram: PM_AMM_ID, record })
    .instruction();
  // The PDA must not be a signer at the outer level (nobody holds its key); the program signs.
  ix.keys.push(...inner.keys.map((k) => ({ ...k, isSigner: k.pubkey.equals(authority) ? false : k.isSigner })));
  return ix;
}

export async function ixCloseMarket(conn: Connection, operator: PublicKey, market: PublicKey, record: PublicKey | null = null) {
  const { accana } = programs(conn);
  return accana.methods
    .closeMarket()
    .accountsPartial({ operator, pool: P.poolPda(), market, closed: P.closedPda(market), record, systemProgram: SystemProgram.programId })
    .instruction();
}

export async function ixPlaceAcca(
  conn: Connection,
  a: {
    user: PublicKey;
    payer: PublicKey;
    quoter: PublicKey;
    nonce: bigint;
    stake: bigint | number;
    legs: { market: PublicKey; side: 1 | 2 }[];
    multiplierBps: bigint | number;
    quoteExpiry: number;
  },
) {
  const { accana } = programs(conn);
  return accana.methods
    .placeAcca(bn(a.nonce), bn(a.stake), Buffer.from(a.legs.map((l) => l.side)), bn(a.multiplierBps), bn(a.quoteExpiry))
    .accountsPartial({
      user: a.user,
      payer: a.payer,
      quoter: a.quoter,
      pool: P.poolPda(),
      vault: P.vaultAta(),
      userToken: P.ata(MUSDC, a.user),
      acca: P.accaPda(a.user, a.nonce),
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .remainingAccounts(a.legs.map((l) => ({ pubkey: l.market, isSigner: false, isWritable: false })))
    .instruction();
}

export async function ixSettleAcca(conn: Connection, acca: PublicKey, owner: PublicKey, legs: PublicKey[]) {
  const { accana } = programs(conn);
  return accana.methods
    .settleAcca()
    .accountsPartial({
      pool: P.poolPda(),
      authority: P.authorityPda(),
      vault: P.vaultAta(),
      acca,
      ownerToken: P.ata(MUSDC, owner),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .remainingAccounts(legs.map((m) => ({ pubkey: m, isSigner: false, isWritable: false })))
    .instruction();
}

// ------------------------------------------------------------------ fetchers

export async function fetchPool(conn: Connection) {
  const { accana } = programs(conn);
  return accana.account.pool.fetchNullable(P.poolPda());
}

export async function fetchLpPosition(conn: Connection, owner: PublicKey) {
  const { accana } = programs(conn);
  return accana.account.lpPosition.fetchNullable(P.lpPda(owner));
}

export async function fetchEpoch(conn: Connection, epoch: bigint | number) {
  const { accana } = programs(conn);
  return accana.account.epochRecord.fetchNullable(P.epochPda(epoch));
}

export async function fetchAccasByOwner(conn: Connection, owner: PublicKey) {
  const { accana } = programs(conn);
  return accana.account.acca.all([{ memcmp: { offset: 8, bytes: owner.toBase58() } }]);
}

/** Net collateral the pool has put into each tracked market (cost basis). */
export async function fetchCostBasis(conn: Connection): Promise<Map<string, bigint>> {
  const { accana } = programs(conn);
  const rows = await accana.account.marketRecord.all();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Map(rows.map((r: any) => [r.account.market.toBase58(), BigInt(r.account.netOut.toString())]));
}

/** Market addresses that have been wound down (close_market marker exists). */
export async function fetchClosedMarkets(conn: Connection): Promise<Set<string>> {
  const { accana } = programs(conn);
   
  const rows = await accana.account.closedMarket.all();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Set(rows.map((r: any) => r.account.market.toBase58()));
}

export async function fetchAllLps(conn: Connection) {
  const { accana } = programs(conn);
  return accana.account.lpPosition.all();
}

export async function fetchAllAccas(conn: Connection) {
  const { accana } = programs(conn);
  return accana.account.acca.all();
}

export async function ixCashOutAcca(
  conn: Connection,
  a: { owner: PublicKey; quoter: PublicKey; acca: PublicKey; legs: PublicKey[]; value: bigint | number; quoteExpiry: number },
) {
  const { accana } = programs(conn);
  return accana.methods
    .cashOutAcca(bn(a.value), bn(a.quoteExpiry))
    .accountsPartial({
      owner: a.owner,
      quoter: a.quoter,
      pool: P.poolPda(),
      authority: P.authorityPda(),
      vault: P.vaultAta(),
      acca: a.acca,
      ownerToken: P.ata(MUSDC, a.owner),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .remainingAccounts(a.legs.map((m) => ({ pubkey: m, isSigner: false, isWritable: false })))
    .instruction();
}

export async function ixCashOutSingle(
  conn: Connection,
  a: { owner: PublicKey; quoter: PublicKey; market: PublicKey; side: "yes" | "no"; shares: bigint | number; value: bigint | number; quoteExpiry: number; record: PublicKey },
) {
  const { accana } = programs(conn);
  const mint = a.side === "yes" ? P.yesMint(a.market) : P.noMint(a.market);
  return accana.methods
    .cashOutSingle(bn(a.shares), bn(a.value), bn(a.quoteExpiry))
    .accountsPartial({
      owner: a.owner,
      quoter: a.quoter,
      pool: P.poolPda(),
      authority: P.authorityPda(),
      vault: P.vaultAta(),
      market: a.market,
      record: a.record,
      ownerOutcome: P.ata(mint, a.owner),
      houseOutcome: P.ata(mint, P.authorityPda()),
      ownerToken: P.ata(MUSDC, a.owner),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixVoidAccaLeg(conn: Connection, a: { operator: PublicKey; acca: PublicKey; market: PublicKey; legIndex: number; newPayout: bigint | number }) {
  const { accana } = programs(conn);
  return accana.methods
    .voidAccaLeg(a.legIndex, bn(a.newPayout))
    .accountsPartial({ operator: a.operator, pool: P.poolPda(), acca: a.acca, market: a.market })
    .instruction();
}

export const TERMS_VERSION = 1;
export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;

export async function ixRegisterProfile(conn: Connection, a: { owner: PublicKey; payer: PublicKey; handle: string; adult: boolean; termsVersion?: number }) {
  const { accana } = programs(conn);
  return accana.methods
    .registerProfile(a.handle, a.adult, a.termsVersion ?? TERMS_VERSION)
    .accountsPartial({ owner: a.owner, payer: a.payer, profile: P.profilePda(a.owner), claim: P.handlePda(a.handle), systemProgram: SystemProgram.programId })
    .instruction();
}

export async function ixUpdateHandle(conn: Connection, a: { owner: PublicKey; payer: PublicKey; oldHandle: string; handle: string }) {
  const { accana } = programs(conn);
  return accana.methods
    .updateHandle(a.handle)
    .accountsPartial({
      owner: a.owner,
      payer: a.payer,
      profile: P.profilePda(a.owner),
      oldClaim: P.handlePda(a.oldHandle),
      newClaim: P.handlePda(a.handle),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function fetchProfile(conn: Connection, owner: PublicKey) {
  const { accana } = programs(conn);
  return accana.account.profile.fetchNullable(P.profilePda(owner));
}

export async function handleTaken(conn: Connection, handle: string): Promise<boolean> {
  return !!(await conn.getAccountInfo(P.handlePda(handle)));
}
