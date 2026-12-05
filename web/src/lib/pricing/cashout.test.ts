import { describe, expect, it } from "vitest";
import { accaCashOut, inPlayProbs, kindProb, matchLambdas, minutesLeftFraction, singleCashOut, type PreMatch } from "./cashout";
import { offeredDecimal } from "./acca";

const pre: PreMatch = { home: 0.5, draw: 0.27, away: 0.23, over25: 0.55 };
const U = 1_000_000;

describe("in-play model", () => {
  it("reproduces the pre-match prices at kick-off", () => {
    const p = inPlayProbs(pre, { phase: "pre", minute: 0, score: { home: 0, away: 0 } });
    expect(p.over25).toBeCloseTo(0.55, 2);
    expect(p.home - p.away).toBeCloseTo((pre.home - pre.away) / 1, 2);
    const l = matchLambdas(pre);
    expect(l.home).toBeGreaterThan(l.away);
  });

  it("moves the right way on a goal and as time runs down", () => {
    const k = inPlayProbs(pre, { phase: "1H", minute: 20, score: { home: 0, away: 0 } });
    const g = inPlayProbs(pre, { phase: "1H", minute: 20, score: { home: 1, away: 0 } });
    expect(g.home).toBeGreaterThan(k.home);
    expect(g.over25).toBeGreaterThan(k.over25);
    const late = inPlayProbs(pre, { phase: "2H", minute: 88, score: { home: 1, away: 0 } });
    expect(late.home).toBeGreaterThan(0.9);
    expect(late.over25).toBeLessThan(0.1);
    const ft = inPlayProbs(pre, { phase: "FT", minute: 90, score: { home: 1, away: 1 } });
    expect(ft.draw).toBeCloseTo(1, 6);
  });

  it("counts minutes left per half", () => {
    expect(minutesLeftFraction({ phase: "HT", minute: 45, score: { home: 0, away: 0 } })).toBe(0.5);
    expect(minutesLeftFraction({ phase: "2H", minute: 95, score: { home: 0, away: 0 } })).toBeCloseTo(2 / 90);
    expect(kindProb("OU25", pre)).toBe(0.55);
    expect(kindProb("ML:H", pre)).toBeNull();
  });
});

describe("acca cash out", () => {
  it("returns about 90% of the stake straight after placing (never above fair value)", () => {
    for (const probs of [[0.5], [0.5, 0.6], [0.5, 0.6, 0.7]]) {
      const payout = Math.floor(10 * U * offeredDecimal(probs));
      const r = accaCashOut(payout, probs.map((prob) => ({ state: "open" as const, prob, inPlay: false })));
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const fair = payout * probs.reduce((a, p) => a * p, 1);
      expect(r.value).toBeLessThanOrEqual(fair);
      // 90% of stake, unless the ticket's own fair value is lower (long accas: 0.95^n compounding)
      expect(r.value / U).toBeCloseTo(Math.min(9, (0.99 * fair) / U), 0);
    }
  });

  it("is worth more once a leg has won, and nothing once a leg has lost", () => {
    const payout = 50 * U;
    const a = accaCashOut(payout, [{ state: "open", prob: 0.5, inPlay: false }, { state: "open", prob: 0.5, inPlay: false }]);
    const b = accaCashOut(payout, [{ state: "won" }, { state: "open", prob: 0.5, inPlay: false }]);
    expect(a.ok && b.ok && b.value > a.value).toBe(true);
    expect(accaCashOut(payout, [{ state: "lost" }, { state: "open", prob: 0.9, inPlay: false }]).ok).toBe(false);
    expect(accaCashOut(payout, [{ state: "won" }, { state: "won" }]).ok).toBe(false);
    expect(accaCashOut(payout, [{ state: "unpriced", reason: "x" }, { state: "won" }])).toEqual({ ok: false, reason: "x" });
  });

  it("charges more in play", () => {
    const pre = accaCashOut(20 * U, [{ state: "open", prob: 0.6, inPlay: false }, { state: "won" }]);
    const live = accaCashOut(20 * U, [{ state: "open", prob: 0.6, inPlay: true }, { state: "won" }]);
    expect(pre.ok && live.ok && live.value < pre.value).toBe(true);
  });
});

describe("single cash out (house buy-back)", () => {
  it("pays below fair and below the shares' face value", () => {
    const r = singleCashOut(10 * U, 0.8);
    expect(r.ok && r.value < 8 * U && r.value > 7 * U).toBe(true);
    expect(singleCashOut(10 * U, 1).ok && singleCashOut(10 * U, 1)).toMatchObject({ ok: true });
    expect(singleCashOut(1000, 0.5).ok).toBe(false);
  });
});
