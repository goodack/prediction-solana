import "server-only";
/**
 * Gas-sponsored relay for burner wallets. Stateless:
 *   build → the server builds the exact tx (fee payer = sponsor), returns it + an HMAC over the
 *           message bytes and metadata.
 *   send  → the client returns it signed by the burner; the server checks the HMAC (so the sponsor
 *           and quoter only ever sign messages the server built), applies the in-play bet delay
 *           (re-checking the market and the live score), co-signs and submits.
 */
import { createHmac, timingSafeEqual } from "crypto";
import { PublicKey, Transaction } from "@solana/web3.js";
import * as A from "../chain/accana";
import * as M from "../chain/pmamm";
import * as P from "../chain/pda";
import { MUSDC } from "../chain/config";
import { buildTx, sendSigned, TxError } from "../chain/tx";
import { checkFixtureExposure, priceAcca, signQuote, verifyQuote, QuoteError, type AccaQuote, type QuoteLeg } from "../pricing/acca";
import { createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { relaySecret, server } from "./env";
import { getState, ourMarketsWith, marketStatus } from "./state";
import { gameShape, isInPlayKind, isLiveKind } from "../live/inplay";
import { parseReplayId } from "../feeds/replay";

export const MAX_SINGLE_STAKE = Number(process.env.MAX_SINGLE_STAKE ?? 25);
export const MAX_ACCA_STAKE = Number(process.env.MAX_ACCA_STAKE ?? 25);
export const BET_DELAY_MS = Number(process.env.BET_DELAY_MS ?? 5_000);

/** Per-wallet build rate limit (per server instance): every build can cost the sponsor rent. */
const buildHits = new Map<string, number[]>();
export function rateLimit(user: string, max = 20, windowMs = 60_000) {
  const t = Date.now();
  const hits = (buildHits.get(user) ?? []).filter((x) => t - x < windowMs);
  if (hits.length >= max) throw new RelayError("Too many requests: slow down a little", 429);
  hits.push(t);
  buildHits.set(user, hits);
  if (buildHits.size > 5_000) buildHits.clear();
}
const U = 1e6;

export class RelayError extends Error {
  status: number;
  constructor(msg: string, status = 400) {
    super(msg);
    this.status = status;
  }
}

export interface BuildMeta {
  kind: "single" | "claim" | "acca" | "lp_deposit" | "lp_withdraw" | "lp_claim";
  user: string;
  market?: string;
  inPlay?: boolean;
  fixtureId?: string;
  score?: string; // "h-a" at build time (in-play)
  price?: number; // YES price at build time (in-play "To win": re-checked after the bet delay)
  side?: "yes" | "no";
  quote?: AccaQuote;
  exp: number; // build expiry (unix secs)
}

function hmac(msg: Buffer, meta: BuildMeta): string {
  const secret = relaySecret();
  if (!secret) throw new RelayError("relay not configured", 500);
  return createHmac("sha256", secret).update(msg).update(JSON.stringify(meta)).digest("base64");
}

async function finish(ixs: Parameters<typeof buildTx>[2], meta: BuildMeta) {
  const { conn, sponsor } = server();
  const tx = await buildTx(conn, sponsor.publicKey, ixs, 1_000_000);
  const msg = tx.serializeMessage();
  return { tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), meta, token: hmac(msg, meta) };
}

const now = () => Math.floor(Date.now() / 1000);

function fixtureOf(fixtureId: string) {
  return getState().then((s) => s.fixtures.find((f) => f.id === fixtureId));
}

export async function buildSingle(user: PublicKey, marketAddr: string, side: "yes" | "no", amount: number) {
  if (!(amount >= 1) || amount > MAX_SINGLE_STAKE) throw new RelayError(`Stake must be between 1 and ${MAX_SINGLE_STAKE} mUSDC`);
  const { conn, sponsor } = server();
  const m = (await ourMarketsWith([marketAddr])).find((x) => x.address === marketAddr);
  if (!m) throw new RelayError("Unknown market");
  if (marketStatus(m, now()) !== "open" || m.price == null) throw new RelayError("Market suspended", 409);
  const market = new PublicKey(marketAddr);
  const inPlay = isInPlayKind(m.parsed!.kind);
  const f = await fixtureOf(m.parsed!.eventId);
  if (m.parsed!.kind.startsWith("GW:") && f) {
    // the window was opened at a score; if the feed already shows another, it's about to suspend
    const w = m.parsed!.label.match(/@(\d+)-(\d+)$/);
    if (w && (Number(w[1]) !== f.score.home || Number(w[2]) !== f.score.away)) throw new RelayError("Market suspended", 409);
  }
  const ixs = [
    ...M.ixOutcomeAtas(sponsor.publicKey, user, market),
    await M.ixSwap(conn, { signer: user, market, direction: side === "yes" ? "usdcToYes" : "usdcToNo", amountIn: BigInt(Math.round(amount * U)), creator: P.authorityPda() }),
  ];
  return finish(ixs, {
    kind: "single",
    user: user.toBase58(),
    market: marketAddr,
    inPlay,
    fixtureId: m.parsed!.eventId,
    score: f ? `${f.score.home}-${f.score.away}` : undefined,
    price: m.price,
    side,
    exp: now() + 60,
  });
}

export async function buildClaim(user: PublicKey, marketAddr: string) {
  const { conn, sponsor } = server();
  const m = (await ourMarketsWith([marketAddr])).find((x) => x.address === marketAddr);
  if (!m || !m.resolved) throw new RelayError("Market not settled yet");
  const market = new PublicKey(marketAddr);
  const win = m.winningSide === 1 ? P.yesMint(market) : P.noMint(market);
  const bal = await conn.getTokenAccountBalance(P.ata(win, user)).catch(() => null);
  const amount = BigInt(bal?.value.amount ?? "0");
  if (amount <= 0n) throw new RelayError("Nothing to collect");
  const ixs = [...M.ixOutcomeAtas(sponsor.publicKey, user, market), await M.ixClaimWinnings(conn, user, market, amount)];
  return finish(ixs, { kind: "claim", user: user.toBase58(), market: marketAddr, exp: now() + 60 });
}

/** Price an acca from the live AMM prices of its legs and sign the quote (30 s). */
export async function quoteAcca(user: PublicKey, legs: { market: string; side: 1 | 2 }[], stake: number) {
  if (!(stake >= 1) || stake > MAX_ACCA_STAKE) throw new RelayError(`Acca stake must be between 1 and ${MAX_ACCA_STAKE} mUSDC`);
  const { conn, quoter } = server();
  const markets = await ourMarketsWith(legs.map((l) => l.market));
  const qlegs: QuoteLeg[] = legs.map((l) => {
    const m = markets.find((x) => x.address === l.market);
    if (!m || marketStatus(m, now()) !== "open" || m.price == null) throw new RelayError("A leg is no longer available", 409);
    if (isInPlayKind(m.parsed!.kind)) throw new RelayError("In-play markets are singles only");
    if (parseReplayId(m.parsed!.eventId)) throw new RelayError("Replays can't go in an acca: back them as singles");
    // Locked odds come from the fair price the market opened at (Polymarket), not the thin AMM
    // spot, which anyone can push for 30 s. Use whichever is shorter, and refuse legs whose spot
    // has been pushed far from fair.
    const spot = l.side === 1 ? m.price : 1 - m.price;
    const seed = m.initialPriceBps / 10_000;
    const fair = l.side === 1 ? seed : 1 - seed;
    if (Math.abs(spot - fair) > 0.2) throw new RelayError("A leg's price is moving fast: try again shortly", 409);
    return { market: l.market, fixtureId: m.parsed!.eventId, side: l.side, fairProb: Math.max(spot, fair) };
  });
  const pool = await A.fetchPool(conn);
  if (!pool || pool.paused) throw new RelayError("The house is closed right now", 503);
  const nonce = (BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000))).toString();
  let q: AccaQuote;
  try {
    q = priceAcca(qlegs, { stake: Math.round(stake * U), owner: user.toBase58(), nonce, now: now() });
    const capital = pool.lastEquity.toNumber() + pool.reserve.toNumber();
    if (q.payout > (capital * pool.ticketCapBps) / 10_000) throw new QuoteError("Potential payout is above the house limit: lower the stake");
    const open = (await A.fetchAllAccas(conn))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((x: any) => x.account.status === 0)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((x: any) => ({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        fixtures: x.account.legs.slice(0, x.account.legCount).map((l: any) => markets.find((m) => m.address === l.market.toBase58())?.parsed?.eventId ?? "?"),
        payout: x.account.payout.toNumber(),
      }));
    checkFixtureExposure(open, { fixtures: q.legs.map((l) => l.fixtureId), payout: q.payout }, capital, 2_000);
  } catch (e) {
    if (e instanceof QuoteError) throw new RelayError(e.message, 409);
    throw e;
  }
  return { quote: q, sig: signQuote(q, quoter.secretKey) };
}

export async function buildAcca(user: PublicKey, quote: AccaQuote, sig: string) {
  const { conn, sponsor, quoter } = server();
  if (quote.owner !== user.toBase58()) throw new RelayError("Quote is for another wallet");
  try {
    verifyQuote(quote, sig, quoter.publicKey.toBytes(), now());
  } catch (e) {
    throw new RelayError((e as Error).message, 409);
  }
  const ix = await A.ixPlaceAcca(conn, {
    user,
    payer: sponsor.publicKey,
    quoter: quoter.publicKey,
    nonce: BigInt(quote.nonce),
    stake: BigInt(quote.stake),
    legs: quote.legs.map((l) => ({ market: new PublicKey(l.market), side: l.side })),
    multiplierBps: BigInt(quote.multiplierBps),
    quoteExpiry: quote.expiry,
  });
  return finish([ix], { kind: "acca", user: user.toBase58(), quote, exp: quote.expiry });
}

export async function buildLp(user: PublicKey, kind: "lp_deposit" | "lp_withdraw" | "lp_claim", amount?: number) {
  const { conn, sponsor } = server();
  const ixs = [];
  const pool = await A.fetchPool(conn);
  const lp = await A.fetchLpPosition(conn, user);
  // settle a previous epoch's request first (one tx)
  if (lp && (!lp.pendingDeposit.isZero() || !lp.pendingWithdrawShares.isZero()) && pool && lp.pendingEpoch.lt(pool.epoch)) {
    ixs.push(await A.ixLpSettle(conn, user, BigInt(lp.pendingEpoch.toString())));
  }
  if (kind === "lp_deposit") {
    if (!(amount && amount >= 1)) throw new RelayError("The smallest deposit is 1 mUSDC");
    ixs.push(await A.ixLpDeposit(conn, user, sponsor.publicKey, BigInt(Math.round(amount * U))));
  } else if (kind === "lp_withdraw") {
    if (!(amount && amount > 0)) throw new RelayError("Enter shares to withdraw");
    ixs.push(await A.ixLpWithdraw(conn, user, BigInt(Math.round(amount * U))));
  } else {
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(sponsor.publicKey, P.ata(MUSDC, user), user, MUSDC));
    ixs.push(await A.ixLpClaim(conn, user));
  }
  return finish(ixs, { kind, user: user.toBase58(), exp: now() + 60 });
}

export async function relaySend(txB64: string, meta: BuildMeta, token: string) {
  const { conn, sponsor, quoter } = server();
  const tx = Transaction.from(Buffer.from(txB64, "base64"));
  const msg = tx.serializeMessage();
  const expect = Buffer.from(hmac(msg, meta), "base64");
  const got = Buffer.from(token, "base64");
  if (expect.length !== got.length || !timingSafeEqual(expect, got)) throw new RelayError("Transaction was modified", 403);
  if (now() > meta.exp) throw new RelayError("Took too long: try again", 409);
  if (!tx.feePayer?.equals(sponsor.publicKey)) throw new RelayError("Bad fee payer", 403);
  const user = new PublicKey(meta.user);
  const userSig = tx.signatures.find((s) => s.publicKey.equals(user));
  if (!userSig?.signature) throw new RelayError("Missing wallet signature", 403);

  // In-play bet delay: hold the bet, then re-check the market and the live score.
  if (meta.kind === "single" && meta.inPlay) {
    await new Promise((r) => setTimeout(r, BET_DELAY_MS));
    const m = await M.fetchMarket(conn, new PublicKey(meta.market!));
    if (!m || m.suspended || m.resolved || m.price == null) throw new RelayError("Not accepted: the market was suspended", 409);
    const f = meta.fixtureId ? await fixtureOf(meta.fixtureId) : undefined;
    const live = isLiveKind(m.parsed?.kind ?? "");
    // basketball scores every few seconds, so its in-play check is the price, not the score
    const scoreMatters = !live || !!(f && gameShape(f)?.suspendOnScore);
    if (f && meta.score && scoreMatters && `${f.score.home}-${f.score.away}` !== meta.score)
      throw new RelayError(`Not accepted: ${f.sport === "soccer" ? "a goal was" : "someone"} scored during the in-play delay`, 409);
    // price-change rule: a move in the backer's favour is fine (the pick fills at the on-chain
    // price, which the house keeps at fair); a move against them of > 3 points is refused
    if (live && meta.price != null) {
      const before = meta.side === "no" ? 1 - meta.price : meta.price;
      const after = meta.side === "no" ? 1 - m.price : m.price;
      if (after - before > 0.03) throw new RelayError("Not accepted: the price moved against you during the in-play delay. Check the new price", 409);
    }
  }

  tx.partialSign(sponsor);
  if (meta.kind === "acca") tx.partialSign(quoter);
  try {
    const sig = await sendSigned(conn, tx);
    return { sig };
  } catch (e) {
    if (e instanceof TxError) throw new RelayError(friendly(e.message), 422);
    throw e;
  }
}

function friendly(msg: string): string {
  if (/InsufficientLiquidity|0x1771|liquidity/i.test(msg)) return "Market suspended";
  if (/insufficient funds|0x1\b/i.test(msg)) return "Not enough mUSDC in your wallet";
  if (/ExposureExceeded/.test(msg)) return "Above the house limit: lower the stake";
  if (/QuoteExpired/.test(msg)) return "Odds expired: refresh and try again";
  if (/LegClosed/.test(msg)) return "A leg has closed";
  if (/MarketExpired|expired/i.test(msg)) return "Market closed";
  return msg.slice(0, 160);
}
