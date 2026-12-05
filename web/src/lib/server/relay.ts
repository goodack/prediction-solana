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
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction } from "@solana/spl-token";
import { relaySecret, server } from "./env";
import { getState, ourMarkets, marketStatus } from "./state";
import { accaCashOutView, accaLeg, liveFairFor, singleCashOutView } from "./cashout";
import { CASHOUT_SLIPPAGE, CASHOUT_TTL_SECS } from "../pricing/cashout";
import { pickRoute, polyOffered, polySane, type Route } from "../pricing/route";
import { polyAsks, polyTokens, walkAsks, depthUsd } from "../feeds/polybook";
import { estimateReturn } from "../client/odds";
import { marketView } from "./state";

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
  kind: "single" | "claim" | "acca" | "lp_deposit" | "lp_withdraw" | "lp_claim" | "cashout_single" | "cashout_acca" | "register" | "rename" | "sweep";
  user: string;
  market?: string;
  side?: "yes" | "no";
  acca?: string;
  inPlay?: boolean;
  fixtureId?: string;
  score?: string; // "h-a" at build time (in-play)
  quote?: AccaQuote;
  /** Cash out: amount the bettor gets (mUSDC), how, and the live scores it was priced at. */
  cashOut?: { value: number; via: "amm" | "house"; scores: Record<string, string> };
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
  const m = (await ourMarkets(1_000)).find((x) => x.address === marketAddr);
  if (!m) throw new RelayError("Unknown market");
  if (marketStatus(m, now()) !== "open" || m.price == null) throw new RelayError("Market suspended", 409);
  const market = new PublicKey(marketAddr);
  const inPlay = m.parsed!.kind.startsWith("GW:");
  const f = await fixtureOf(m.parsed!.eventId);
  if (inPlay && f) {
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
    exp: now() + 60,
  });
}

export async function buildClaim(user: PublicKey, marketAddr: string) {
  const { conn, sponsor } = server();
  const m = (await ourMarkets(1_000)).find((x) => x.address === marketAddr);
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
  const markets = await ourMarkets(1_000);
  const qlegs: QuoteLeg[] = legs.map((l) => {
    const m = markets.find((x) => x.address === l.market);
    if (!m || marketStatus(m, now()) !== "open" || m.price == null) throw new RelayError("A leg is no longer available", 409);
    if (m.parsed!.kind.startsWith("GW:")) throw new RelayError("In-play windows can't go in an acca");
    if (m.parsed!.eventId.startsWith("R")) throw new RelayError("Replays can't go in an acca: back them as singles");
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

/**
 * Quote a single through the liquidity router: our AMM's return for this stake vs Polymarket's
 * order book (+ margin). If Polymarket wins, the pool books it as a 1-leg locked-odds ticket
 * (signed quote, 30 s), settled from our market's result like any acca.
 */
export async function quoteSingle(user: PublicKey, marketAddr: string, side: "yes" | "no", stake: number): Promise<{ route: Route | null; depth: number | null; quote?: AccaQuote; sig?: string }> {
  if (!(stake >= 1) || stake > MAX_SINGLE_STAKE) throw new RelayError(`Stake must be between 1 and ${MAX_SINGLE_STAKE} mUSDC`);
  const { conn, quoter } = server();
  const markets = await ourMarkets(1_000);
  const m = markets.find((x) => x.address === marketAddr);
  if (!m) throw new RelayError("Unknown market");
  const t = now();
  if (marketStatus(m, t) !== "open" || m.price == null) throw new RelayError("Market suspended", 409);
  const kind = m.parsed!.kind;
  const f = await fixtureOf(m.parsed!.eventId);
  const view = marketView(m, t);
  const ammOut = estimateReturn(view, side, stake);
  const accanaOdds = ammOut > 0 ? Math.floor((ammOut / stake) * 100) / 100 : null;
  // Polymarket only before kick-off, on real (non-replay) fixtures it lists
  let polyOdds: number | null = null;
  let depth: number | null = null;
  if (f && !f.replay && !kind.startsWith("GW:") && f.phase === "pre") {
    const tokens = await polyTokens(f, kind, m.parsed!.label).catch(() => null);
    if (tokens) {
      const token = side === "yes" ? tokens.yes : tokens.no;
      const asks = (await polyAsks([token]).catch(() => new Map())).get(token) ?? [];
      const w = walkAsks(asks, stake);
      // sanity-check against the fair price the market opened at: the thin AMM spot can be pushed
      // far off by a few bets, which is exactly when Polymarket's depth matters most
      const seed = m.initialPriceBps / 1e4;
      const fair = side === "yes" ? seed : 1 - seed;
      if (w.filled && polySane(w.avg, fair)) {
        polyOdds = polyOffered(w.shares, stake);
        depth = Math.round(depthUsd(asks));
      }
    }
  }
  const route = pickRoute(accanaOdds, polyOdds);
  if (!route || route.best === "accana") return { route, depth };
  const pool = await A.fetchPool(conn);
  if (!pool || pool.paused) throw new RelayError("The house is closed right now", 503);
  const multiplierBps = Math.round(route.odds * 10_000);
  const stakeBase = Math.round(stake * U);
  const payout = Math.floor((stakeBase * multiplierBps) / 10_000);
  const capital = pool.lastEquity.toNumber() + pool.reserve.toNumber();
  if (payout > (capital * pool.ticketCapBps) / 10_000) throw new RelayError("Potential payout is above the house limit: lower the stake", 409);
  const nonce = (BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000))).toString();
  const quote: AccaQuote = {
    legs: [{ market: marketAddr, fixtureId: m.parsed!.eventId, side: side === "yes" ? 1 : 2, fairProb: 1 / route.odds }],
    stake: stakeBase,
    multiplierBps,
    payout,
    fairDecimal: route.odds,
    offeredDecimal: route.odds,
    expiry: t + 30,
    owner: user.toBase58(),
    nonce,
  };
  try {
    const open = (await A.fetchAllAccas(conn))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((x: any) => x.account.status === 0)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((x: any) => ({ fixtures: x.account.legs.slice(0, x.account.legCount).map((l: any) => markets.find((mm) => mm.address === l.market.toBase58())?.parsed?.eventId ?? "?"), payout: x.account.payout.toNumber() }));
    checkFixtureExposure(open, { fixtures: [m.parsed!.eventId], payout }, capital, 2_000);
  } catch (e) {
    if (e instanceof QuoteError) throw new RelayError(e.message, 409);
    throw e;
  }
  return { route, depth, quote, sig: signQuote(quote, quoter.secretKey) };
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

/** Refuse if the value has dropped more than the slippage allowance below what the bettor saw. */
function checkExpected(value: number, expect?: number) {
  if (expect != null && expect > 0 && value < expect * (1 - CASHOUT_SLIPPAGE)) {
    throw new RelayError(`Cash-out value has changed to ${value.toFixed(2)}: check and try again`, 409);
  }
}

const scoreKey = (f: { score: { home: number; away: number } }) => `${f.score.home}-${f.score.away}`;

/** Cash out a single: sell to the AMM while the market trades, else the house buys it back. */
export async function buildCashOutSingle(user: PublicKey, marketAddr: string, side: "yes" | "no", expect?: number) {
  const { conn, sponsor, quoter } = server();
  const markets = await ourMarkets(1_000);
  const m = markets.find((x) => x.address === marketAddr);
  if (!m) throw new RelayError("Unknown market");
  const market = new PublicKey(marketAddr);
  const mint = side === "yes" ? P.yesMint(market) : P.noMint(market);
  const bal = await conn.getTokenAccountBalance(P.ata(mint, user)).catch(() => null);
  const sharesBase = BigInt(bal?.value.amount ?? "0");
  if (sharesBase <= 0n) throw new RelayError("Nothing to cash out");
  const f = await fixtureOf(m.parsed!.eventId);
  const co = singleCashOutView(m, side, Number(sharesBase) / U, f, markets, now(), await liveFairFor([f]));
  if (!co.available) throw new RelayError(`Cash out unavailable: ${co.reason}`, 409);
  checkExpected(co.value, expect);
  const scores: Record<string, string> = co.inPlay && f ? { [f.id]: scoreKey(f) } : {};
  let ixs;
  if (co.via === "amm") {
    // Sell every share; accept down to the slippage allowance below the estimate.
    const minOut = BigInt(Math.floor(co.value * (1 - CASHOUT_SLIPPAGE) * U));
    ixs = [
      ...M.ixOutcomeAtas(sponsor.publicKey, user, market),
      await M.ixSwap(conn, { signer: user, market, direction: side === "yes" ? "yesToUsdc" : "noToUsdc", amountIn: sharesBase, minOut, creator: P.authorityPda() }),
    ];
  } else {
    ixs = [
      createAssociatedTokenAccountIdempotentInstruction(sponsor.publicKey, P.ata(mint, P.authorityPda()), P.authorityPda(), mint),
      await A.ixCashOutSingle(conn, {
        owner: user,
        quoter: quoter.publicKey,
        market,
        side,
        shares: sharesBase,
        value: BigInt(Math.round(co.value * U)),
        quoteExpiry: now() + CASHOUT_TTL_SECS,
        record: P.recordPda(market),
      }),
    ];
  }
  return finish(ixs, {
    kind: "cashout_single",
    user: user.toBase58(),
    market: marketAddr,
    side,
    inPlay: co.inPlay,
    fixtureId: m.parsed!.eventId,
    cashOut: { value: co.value, via: co.via, scores },
    exp: now() + CASHOUT_TTL_SECS,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function valueAcca(payout: number, legs: any[], t: number) {
  const markets = await ourMarkets(1_000);
  const state = await getState();
  const scores: Record<string, string> = {};
  const fx = legs.map((l) => state.fixtures.find((x) => x.id === markets.find((m) => m.address === l.market.toBase58())?.parsed?.eventId));
  const live = await liveFairFor(fx);
  const legStates = legs.map((l, i) => {
    const m = markets.find((x) => x.address === l.market.toBase58());
    const f = fx[i];
    const ls = accaLeg(m, l.side, f, markets, t, live);
    if (ls.state === "open" && ls.inPlay && f) scores[f.id] = scoreKey(f);
    return ls;
  });
  return { co: accaCashOutView(payout, legStates), scores };
}

/** Re-price an in-play cash out after the bet delay (the value it was signed at must still hold). */
async function repriceCashOut(meta: BuildMeta): Promise<number | null> {
  const { conn } = server();
  const user = new PublicKey(meta.user);
  if (meta.kind === "cashout_acca") {
    const acca = (await A.fetchAccasByOwner(conn, user)).find((x: { publicKey: PublicKey }) => x.publicKey.toBase58() === meta.acca);
    if (!acca || acca.account.status !== 0) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const legs = (acca.account.legs as any[]).slice(0, acca.account.legCount);
    const { co } = await valueAcca(acca.account.payout.toNumber(), legs, now());
    return co.available ? co.value : null;
  }
  const markets = await ourMarkets(0);
  const m = markets.find((x) => x.address === meta.market);
  if (!m || !meta.side) return null;
  const mint = meta.side === "yes" ? P.yesMint(new PublicKey(m.address)) : P.noMint(new PublicKey(m.address));
  const bal = await conn.getTokenAccountBalance(P.ata(mint, user)).catch(() => null);
  const f = await fixtureOf(m.parsed!.eventId);
  const co = singleCashOutView(m, meta.side, Number(bal?.value.amount ?? 0) / U, f, markets, now(), await liveFairFor([f]));
  return co.available ? co.value : null;
}

/** Cash out an acca: the house buys the ticket back at the quoter's value. */
export async function buildCashOutAcca(user: PublicKey, accaAddr: string, expect?: number) {
  const { conn, quoter } = server();
  const acca = (await A.fetchAccasByOwner(conn, user)).find((x: { publicKey: PublicKey }) => x.publicKey.toBase58() === accaAddr);
  if (!acca) throw new RelayError("Acca not found for this wallet");
  if (acca.account.status !== 0) throw new RelayError("This acca has already settled");
  const t = now();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const legs = (acca.account.legs as any[]).slice(0, acca.account.legCount);
  const { co, scores } = await valueAcca(acca.account.payout.toNumber(), legs, t);
  if (!co.available) throw new RelayError(`Cash out unavailable: ${co.reason}`, 409);
  checkExpected(co.value, expect);
  const ix = await A.ixCashOutAcca(conn, {
    owner: user,
    quoter: quoter.publicKey,
    acca: new PublicKey(accaAddr),
    legs: legs.map((l) => l.market as PublicKey),
    value: BigInt(Math.round(co.value * U)),
    quoteExpiry: t + CASHOUT_TTL_SECS,
  });
  return finish([ix], {
    kind: "cashout_acca",
    user: user.toBase58(),
    acca: accaAddr,
    inPlay: co.inPlay,
    cashOut: { value: co.value, via: "house", scores },
    exp: t + CASHOUT_TTL_SECS,
  });
}

/** Register an account (handle + 18+ + terms) or change the handle; the house pays the rent. */
export async function buildProfile(user: PublicKey, kind: "register" | "rename", handle: string, adult: boolean) {
  const { conn, sponsor } = server();
  const h = String(handle ?? "").trim().toLowerCase();
  if (!A.HANDLE_RE.test(h)) throw new RelayError("Handles are 3–20 characters: letters, numbers and _");
  if (await A.handleTaken(conn, h)) throw new RelayError("That handle is taken", 409);
  const profile = await A.fetchProfile(conn, user);
  let ix;
  if (kind === "register") {
    if (profile) throw new RelayError("This wallet already has an account", 409);
    if (adult !== true) throw new RelayError("You must be 18 or over to register");
    ix = await A.ixRegisterProfile(conn, { owner: user, payer: sponsor.publicKey, handle: h, adult: true });
  } else {
    if (!profile) throw new RelayError("Register first");
    ix = await A.ixUpdateHandle(conn, { owner: user, payer: sponsor.publicKey, oldHandle: profile.handle, handle: h });
  }
  return finish([ix], { kind, user: user.toBase58(), exp: now() + 60 });
}

/** Move all of a wallet's test mUSDC to another wallet (guest → connected); the house pays the fee. */
export async function buildSweep(user: PublicKey, to: PublicKey) {
  const { conn, sponsor } = server();
  if (to.equals(user)) throw new RelayError("That's the same wallet");
  const bal = await conn.getTokenAccountBalance(P.ata(MUSDC, user)).catch(() => null);
  const amount = BigInt(bal?.value.amount ?? "0");
  if (amount <= 0n) throw new RelayError("Nothing to move");
  const ixs = [
    createAssociatedTokenAccountIdempotentInstruction(sponsor.publicKey, P.ata(MUSDC, to), to, MUSDC),
    createTransferInstruction(P.ata(MUSDC, user), P.ata(MUSDC, to), user, amount),
  ];
  return finish(ixs, { kind: "sweep", user: user.toBase58(), exp: now() + 60 });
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
    if (!m || m.suspended || m.resolved || m.price == null) throw new RelayError("Bet not accepted: the market was suspended", 409);
    const f = meta.fixtureId ? await fixtureOf(meta.fixtureId) : undefined;
    if (f && meta.score && `${f.score.home}-${f.score.away}` !== meta.score) throw new RelayError("Bet not accepted: goal scored during the bet delay", 409);
  }

  // Cash out in play: the same delay, then the market must still be trading (AMM sale) and no
  // goal may have gone in since it was priced.
  if ((meta.kind === "cashout_single" || meta.kind === "cashout_acca") && meta.inPlay) {
    await new Promise((r) => setTimeout(r, BET_DELAY_MS));
    if (meta.cashOut?.via === "amm" && meta.market) {
      const m = await M.fetchMarket(conn, new PublicKey(meta.market));
      if (!m || m.suspended || m.resolved || m.price == null) throw new RelayError("Cash out not accepted: the market was suspended", 409);
    }
    for (const [id, sc] of Object.entries(meta.cashOut?.scores ?? {})) {
      const f = await fixtureOf(id);
      if (!f || scoreKey(f) !== sc) throw new RelayError("Cash out not accepted: a goal went in during the delay", 409);
      if (f.phase === "FT") throw new RelayError("Cash out not accepted: the match has finished", 409);
    }
    // House buy-backs: price it again now; the signed value must still be covered.
    if (meta.cashOut?.via === "house") {
      const v = await repriceCashOut(meta);
      if (v == null || v < meta.cashOut.value * 0.98) throw new RelayError(`Cash out not accepted: the value changed${v != null ? ` to ${v.toFixed(2)}` : ""}`, 409);
    }
  }

  tx.partialSign(sponsor);
  if (meta.kind === "acca" || (meta.kind === "cashout_single" && meta.cashOut?.via === "house") || meta.kind === "cashout_acca") tx.partialSign(quoter);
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
  if (/LegLost/.test(msg)) return "A leg has lost: nothing to cash out";
  if (/BadCashOut/.test(msg)) return "Cash-out value out of range: refresh and try again";
  if (/[Ss]lippage|MinOut|0x1772/.test(msg)) return "Price moved: check the new cash-out value";
  if (/MarketExpired|expired/i.test(msg)) return "Market closed";
  return msg.slice(0, 160);
}
