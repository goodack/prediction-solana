import { describe, expect, it } from "vitest";
import { layOffShares, legExposures } from "./hedge";

describe("paper hedger exposure", () => {
  it("a single's exposure is its full payout on its own outcome", () => {
    const e = legExposures([{ payout: 100, legs: [{ market: "A", side: 1, prob: 0.4 }] }]);
    expect(e).toEqual([{ market: "A", side: 1, exposure: 100, tickets: 1 }]);
  });
  it("an acca leg's exposure is weighted by the other legs' chances; won legs drop out", () => {
    const e = legExposures([
      { payout: 200, legs: [{ market: "A", side: 1, prob: 0.5 }, { market: "B", side: 1, prob: 0.25 }] },
      { payout: 100, legs: [{ market: "A", side: 1, prob: 0.5, decided: "won" }, { market: "C", side: 2, prob: 0.6 }] },
    ]);
    const by = Object.fromEntries(e.map((x) => [`${x.market}:${x.side}`, x.exposure]));
    expect(by["A:1"]).toBeCloseTo(200 * 0.25);
    expect(by["B:1"]).toBeCloseTo(200 * 0.5);
    expect(by["C:2"]).toBeCloseTo(100);
  });
  it("lost tickets carry no exposure; lay-offs only above the threshold", () => {
    expect(legExposures([{ payout: 500, legs: [{ market: "A", side: 1, prob: 0.5, decided: "lost" }, { market: "B", side: 1, prob: 0.5 }] }])).toEqual([]);
    expect(layOffShares(40, 50)).toBe(0);
    expect(layOffShares(130, 50)).toBe(80);
  });
});
