/**
 * House operations: the operator drives the Accana authority PDA through `market_cpi`.
 * Every action is idempotent-ish (checks chain state first) so a retried cron tick is harmless.
 */
import { Connection, Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { capitalPhi, i80f48ToNumber, phi, phiInv } from "@pm-amm/sdk/math";
import { MUSDC } from "./config";
import * as A from "./accana";
import * as M from "./pmamm";
import * as P from "./pda";
import { marketId, marketName, type MarketKind } from "./names";
import { send } from "./tx";

export interface HouseCtx {
  conn: Connection;
  operator: Keypair;
}

const authority = () => P.authorityPda();

async function cpi(h: HouseCtx, inner: TransactionInstruction | Promise<TransactionInstruction>, record: PublicKey | null = null) {
  return A.wrapMarketCpi(h.conn, h.operator.publicKey, await inner, record);
}

async function tokenAmount(conn: Connection, account: PublicKey): Promise<bigint> {
  const r = await conn.getTokenAccountBalance(account).catch(() => null);
  return r ? BigInt(r.value.amount) : 0n;
}

/** Create a market owned by the authority PDA and seed it from the pool. Returns the market address. */
export async function createMarket(
  h: HouseCtx,
  a: { eventId: string; kind: MarketKind; label: string; endTs: number; priceBps: number; seed: bigint },
): Promise<{ market: PublicKey; sig: string | null }> {
  const id = marketId(a.eventId, a.kind);
  const market = P.marketPda(id);
  const existing = await M.fetchMarket(h.conn, market);
  if (existing) return { market, sig: null };
  const priceBps = Math.min(9_800, Math.max(200, Math.round(a.priceBps)));
  const record = P.recordPda(market);
  const ixs = [
    await cpi(h, M.ixInitializeMarket(h.conn, { authority: authority(), id, endTs: a.endTs, name: marketName(a.eventId, a.kind, a.label), initialPriceBps: priceBps })),
    await A.ixTrackMarket(h.conn, h.operator.publicKey, market),
    await cpi(h, M.ixDeposit(h.conn, authority(), market, a.seed), record),
  ];
  const sig = await send(h.conn, ixs, [h.operator]);
  return { market, sig };
}

/** Add pool liquidity to a live market (at its current price). */
export async function topUp(h: HouseCtx, market: PublicKey, amount: bigint): Promise<string> {
  return send(h.conn, [await cpi(h, M.ixDeposit(h.conn, authority(), market, amount), P.recordPda(market))], [h.operator]);
}

/** Suspend = withdraw 100% of the pool's liquidity (every swap then reverts). */
export async function suspend(h: HouseCtx, market: PublicKey): Promise<string | null> {
  const lp = await M.fetchLp(h.conn, market, authority());
  if (!lp || lp.shares.isZero()) return null;
  const ixs = [
    ...M.ixOutcomeAtas(h.operator.publicKey, authority(), market),
    await cpi(h, M.ixWithdraw(h.conn, authority(), market, BigInt(lp.shares.toString())), await A.recordIfExists(h.conn, market)),
  ];
  return send(h.conn, ixs, [h.operator]);
}

/** Turn matched YES+NO inventory back into collateral in the vault. */
export async function redeemInventory(h: HouseCtx, market: PublicKey): Promise<string | null> {
  const y = await tokenAmount(h.conn, P.ata(P.yesMint(market), authority()));
  const n = await tokenAmount(h.conn, P.ata(P.noMint(market), authority()));
  const pair = y < n ? y : n;
  if (pair <= 0n) return null;
  return send(h.conn, [await cpi(h, M.ixRedeemPair(h.conn, authority(), market, pair), await A.recordIfExists(h.conn, market))], [h.operator]);
}

/**
 * Reopen a suspended market: re-deposit `seed` (price snaps back to the seed price), then one
 * exact swap from the pool to move the price to `target` (fair). Returns the signatures.
 */
export async function reopen(h: HouseCtx, market: PublicKey, seed: bigint, target: number): Promise<string[]> {
  const sigs: string[] = [];
  const m = await M.fetchMarket(h.conn, market);
  if (!m) throw new Error("market not found");
  if (m.resolved) return sigs;
  if (m.suspended) {
    sigs.push(await send(h.conn, [await cpi(h, M.ixDeposit(h.conn, authority(), market, seed), await A.recordIfExists(h.conn, market))], [h.operator]));
  }
  const r = await repriceTo(h, market, target);
  if (r) sigs.push(r);
  return sigs;
}

/** Closed-form swap from the pool that moves a market's YES price to `target`. */
export async function repriceTo(h: HouseCtx, market: PublicKey, target: number): Promise<string | null> {
  const { pm } = (await import("./programs")).programs(h.conn);
  const raw = await pm.account.market.fetch(market);
  const slot = await h.conn.getSlot("confirmed");
  const now = (await h.conn.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
  const q = quoteReprice(raw, Math.min(0.97, Math.max(0.03, target)), now);
  if (!q || q.amountIn < 10_000) return null; // < 0.01 mUSDC: already there
  const ixs = [
    ...M.ixOutcomeAtas(h.operator.publicKey, authority(), market),
    await cpi(h, M.ixSwap(h.conn, { signer: authority(), market, direction: q.direction, amountIn: BigInt(q.amountIn), creator: authority() }), await A.recordIfExists(h.conn, market)),
  ];
  return send(h.conn, ixs, [h.operator]);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function quoteReprice(m: any, target: number, nowSecs: number) {
  const lZero = i80f48ToNumber(m.lZero);
  if (lZero === 0) return null;
  const endTs = m.endTs.toNumber();
  const lastTs = m.lastAccrualTs.toNumber();
  const lEffLast = lZero * Math.sqrt(Math.max(endTs - lastTs, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  const p0 = capitalPhi((y - x) / lEffLast);
  const lEffNow = lZero * Math.sqrt(Math.max(endTs - nowSecs - 2, 1));
  const k = lEffNow / lEffLast;
  const now = { x: x * k, y: y * k };
  const u = phiInv(target);
  const tgt = { x: lEffNow * (u * target + phi(u) - u), y: lEffNow * (u * target + phi(u)) };
  if (target > p0) {
    const net = tgt.y - now.y;
    return { p0, direction: "usdcToYes" as const, amountIn: Math.ceil(net / 0.98) };
  }
  const net = tgt.x - now.x;
  return { p0, direction: "usdcToNo" as const, amountIn: Math.ceil(net / 0.98) };
}

/** Resolve (after end_ts), claim the pool's residuals + winnings, and mark the market closed. */
export async function resolveAndWindDown(h: HouseCtx, market: PublicKey, side: "yes" | "no"): Promise<string[]> {
  const sigs: string[] = [];
  const record = await A.recordIfExists(h.conn, market);
  let m = await M.fetchMarket(h.conn, market);
  if (!m) throw new Error("market not found");
  if (!m.resolved) {
    sigs.push(await send(h.conn, [await cpi(h, M.ixResolve(h.conn, authority(), market, side))], [h.operator]));
    m = await M.fetchMarket(h.conn, market);
  }
  const ixs: TransactionInstruction[] = [...M.ixOutcomeAtas(h.operator.publicKey, authority(), market)];
  const lp = await M.fetchLp(h.conn, market, authority());
  if (lp && !lp.shares.isZero()) ixs.push(await cpi(h, M.ixClaimLpResiduals(h.conn, authority(), market), record));
  sigs.push(await send(h.conn, ixs, [h.operator]));
  const win = side === "yes" ? P.yesMint(market) : P.noMint(market);
  const bal = await tokenAmount(h.conn, P.ata(win, authority()));
  if (bal > 0n) sigs.push(await send(h.conn, [await cpi(h, M.ixClaimWinnings(h.conn, authority(), market, bal), record)], [h.operator]));
  sigs.push(await send(h.conn, [await A.ixCloseMarket(h.conn, h.operator.publicKey, market, record)], [h.operator]));
  return sigs;
}

export async function vaultBalance(conn: Connection): Promise<bigint> {
  return tokenAmount(conn, P.vaultAta());
}

export const USDC_MINT = MUSDC;
