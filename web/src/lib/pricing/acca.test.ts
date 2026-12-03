import { describe, expect, it } from "vitest";
import nacl from "tweetnacl";
import {
  QuoteError,
  checkFixtureExposure,
  offeredDecimal,
  priceAcca,
  signQuote,
  verifyQuote,
  type QuoteLeg,
} from "./acca";

const leg = (fixtureId: string, p: number, i = 0): QuoteLeg => ({ market: `M${fixtureId}${i}`, fixtureId, side: 1, fairProb: p });
const base = { stake: 10_000_000, owner: "Owner111", nonce: "7", now: 1_000 };

describe("per-leg compounded margin", () => {
  it("applies (1 - 5%)^n to the fair odds", () => {
    // fair 2.0 × 2.0 = 4.0; 0.95^2 = 0.9025 → 3.61
    expect(offeredDecimal([0.5, 0.5])).toBe(3.61);
    // 4 legs at evens: 16 × 0.95^4 = 13.0321 → 13.03 (≈ 18.5% overall margin)
    expect(offeredDecimal([0.5, 0.5, 0.5, 0.5])).toBe(13.03);
  });
  it("rounds odds down (house-favourable) and computes the payout", () => {
    const q = priceAcca([leg("a", 0.45), leg("b", 0.55)], base);
    expect(q.offeredDecimal).toBe(3.64); // 4.0404 × 0.9025 = 3.6464 → 3.64
    expect(q.multiplierBps).toBe(36_400);
    expect(q.payout).toBe(36_400_000);
    expect(q.expiry).toBe(1_030);
  });
});

describe("leg validation", () => {
  it("blocks two legs on the same match", () => {
    expect(() => priceAcca([leg("a", 0.5, 0), leg("a", 0.3, 1)], base)).toThrow(/same match/);
  });
  it("needs 2-5 legs", () => {
    expect(() => priceAcca([leg("a", 0.5)], base)).toThrow(QuoteError);
    const six = ["a", "b", "c", "d", "e", "f"].map((f) => leg(f, 0.5));
    expect(() => priceAcca(six, base)).toThrow(/2–5/);
  });
  it("rejects near-certain padding legs", () => {
    expect(() => priceAcca([leg("a", 0.99), leg("b", 0.5)], base)).toThrow(/range/);
  });
});

describe("signed quotes", () => {
  const quoter = nacl.sign.keyPair();
  it("verifies a fresh quote", () => {
    const q = priceAcca([leg("a", 0.4), leg("b", 0.6)], base);
    const sig = signQuote(q, quoter.secretKey);
    expect(() => verifyQuote(q, sig, quoter.publicKey, 1_010)).not.toThrow();
  });
  it("rejects an expired quote", () => {
    const q = priceAcca([leg("a", 0.4), leg("b", 0.6)], base);
    const sig = signQuote(q, quoter.secretKey);
    expect(() => verifyQuote(q, sig, quoter.publicKey, 1_031)).toThrow(/expired/);
  });
  it("rejects a tampered multiplier", () => {
    const q = priceAcca([leg("a", 0.4), leg("b", 0.6)], base);
    const sig = signQuote(q, quoter.secretKey);
    expect(() => verifyQuote({ ...q, multiplierBps: q.multiplierBps + 1 }, sig, quoter.publicKey, 1_010)).toThrow(/signature/);
  });
  it("rejects another key's signature", () => {
    const q = priceAcca([leg("a", 0.4), leg("b", 0.6)], base);
    const sig = signQuote(q, nacl.sign.keyPair().secretKey);
    expect(() => verifyQuote(q, sig, quoter.publicKey, 1_010)).toThrow(/signature/);
  });
});

describe("fixture exposure cap", () => {
  it("caps open payout per fixture as % of pool", () => {
    const open = [{ fixtures: ["a", "b"], payout: 300 }];
    // capital 10,000 × 5% = 500 per fixture
    expect(() => checkFixtureExposure(open, { fixtures: ["a", "c"], payout: 200 }, 10_000, 500)).not.toThrow();
    expect(() => checkFixtureExposure(open, { fixtures: ["a", "c"], payout: 201 }, 10_000, 500)).toThrow(/limit/);
    expect(() => checkFixtureExposure(open, { fixtures: ["c", "d"], payout: 500 }, 10_000, 500)).not.toThrow();
  });
});
