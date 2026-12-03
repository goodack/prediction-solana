/**
 * Accumulator pricing + signed quotes.
 *
 * Offered odds = Π(1/p_i) × (1 − m)^n, rounded down to 2 dp (bookmaker standard per-leg margin,
 * compounding: 5% on 4 legs ≈ 18.5% overall). Legs must be on different fixtures (same-match legs
 * are correlated; the program also blocks them on-chain). A quote is valid for 30 s and is
 * signed (ed25519) by the quoter key; the same key co-signs the on-chain `place_acca` tx.
 */
import nacl from "tweetnacl";

export const LEG_MARGIN = 0.05;
export const QUOTE_TTL_SECS = 30;
export const MIN_LEGS = 2;
export const MAX_LEGS = 5;
export const MIN_LEG_PROB = 0.03;
export const MAX_LEG_PROB = 0.97;

export interface QuoteLeg {
  market: string; // pm-AMM market address
  fixtureId: string; // ESPN event id (fixture key)
  side: 1 | 2; // 1 = YES, 2 = NO
  fairProb: number; // fair probability of this leg winning
}

export interface AccaQuote {
  legs: QuoteLeg[];
  stake: number; // base units
  multiplierBps: number; // offered decimal odds × 10_000
  payout: number; // base units
  fairDecimal: number;
  offeredDecimal: number;
  expiry: number; // unix secs
  owner: string; // wallet the quote is for
  nonce: string; // u64 as string
}

export class QuoteError extends Error {}

export function offeredDecimal(probs: number[], margin = LEG_MARGIN): number {
  const fair = probs.reduce((a, p) => a / p, 1);
  return Math.floor(fair * Math.pow(1 - margin, probs.length) * 100) / 100;
}

export function validateLegs(legs: QuoteLeg[]) {
  if (legs.length < MIN_LEGS || legs.length > MAX_LEGS) throw new QuoteError(`An acca needs ${MIN_LEGS}–${MAX_LEGS} legs`);
  const fixtures = new Set(legs.map((l) => l.fixtureId));
  if (fixtures.size !== legs.length) throw new QuoteError("Two legs on the same match can't go in one acca");
  const markets = new Set(legs.map((l) => l.market));
  if (markets.size !== legs.length) throw new QuoteError("Duplicate leg");
  for (const l of legs) {
    if (!(l.fairProb >= MIN_LEG_PROB && l.fairProb <= MAX_LEG_PROB)) throw new QuoteError("Leg price out of range");
    if (l.side !== 1 && l.side !== 2) throw new QuoteError("Bad side");
  }
}

export function priceAcca(
  legs: QuoteLeg[],
  a: { stake: number; owner: string; nonce: string; now: number; margin?: number },
): AccaQuote {
  validateLegs(legs);
  if (!(a.stake > 0)) throw new QuoteError("Stake must be positive");
  const probs = legs.map((l) => l.fairProb);
  const offered = offeredDecimal(probs, a.margin ?? LEG_MARGIN);
  if (offered <= 1) throw new QuoteError("Odds too short");
  const multiplierBps = Math.round(offered * 10_000);
  const payout = Math.floor((a.stake * multiplierBps) / 10_000);
  return {
    legs,
    stake: a.stake,
    multiplierBps,
    payout,
    fairDecimal: Math.round(probs.reduce((x, p) => x / p, 1) * 100) / 100,
    offeredDecimal: offered,
    expiry: a.now + QUOTE_TTL_SECS,
    owner: a.owner,
    nonce: a.nonce,
  };
}

/** Canonical bytes that the quoter signs. */
export function quoteMessage(q: AccaQuote): Uint8Array {
  const legs = q.legs.map((l) => `${l.market}:${l.side}`).join(",");
  return new TextEncoder().encode(
    `accana-quote-v1|${q.owner}|${q.nonce}|${q.stake}|${q.multiplierBps}|${q.expiry}|${legs}`,
  );
}

export function signQuote(q: AccaQuote, quoterSecretKey: Uint8Array): string {
  return Buffer.from(nacl.sign.detached(quoteMessage(q), quoterSecretKey)).toString("base64");
}

export function verifyQuote(q: AccaQuote, sigB64: string, quoterPubkey: Uint8Array, now: number): void {
  const ok = nacl.sign.detached.verify(quoteMessage(q), Buffer.from(sigB64, "base64"), quoterPubkey);
  if (!ok) throw new QuoteError("Quote signature invalid");
  if (now > q.expiry) throw new QuoteError("Quote expired: odds have been refreshed");
}

export interface OpenTicket {
  fixtures: string[];
  payout: number;
}

/**
 * Per-fixture exposure cap (B6 #3): total potential payout of open accas touching each fixture
 * must stay ≤ capBps of pool capital. Ticket and total caps are enforced on-chain.
 */
export function checkFixtureExposure(open: OpenTicket[], next: OpenTicket, capital: number, capBps: number): void {
  const cap = (capital * capBps) / 10_000;
  for (const f of next.fixtures) {
    const used = open.filter((t) => t.fixtures.includes(f)).reduce((a, t) => a + t.payout, 0);
    if (used + next.payout > cap) throw new QuoteError("This match has hit its acca limit for now");
  }
}
