import { describe, expect, it } from "vitest";
import { costForShares, depthUsd, walkAsks } from "./polybook";

describe("Polymarket order-book walk", () => {
  const asks = [
    { price: 0.32, size: 100 }, // 32 USDC
    { price: 0.31, size: 50 }, // 15.5 USDC (cheapest)
    { price: 0.35, size: 1000 },
  ];
  it("fills cheapest first and reports the average price", () => {
    const r = walkAsks(asks, 10);
    expect(r.filled).toBe(true);
    expect(r.avg).toBeCloseTo(0.31, 6);
    expect(r.shares).toBeCloseTo(10 / 0.31, 6);
  });
  it("walks into deeper levels for a bigger stake", () => {
    const r = walkAsks(asks, 40); // 15.5 @ .31, 24.5 @ .32
    expect(r.shares).toBeCloseTo(50 + 24.5 / 0.32, 6);
    expect(r.avg).toBeGreaterThan(0.31);
    expect(r.avg).toBeLessThan(0.32);
  });
  it("reports a partial fill when the book runs out", () => {
    const r = walkAsks([{ price: 0.5, size: 10 }], 20);
    expect(r.filled).toBe(false);
    expect(r.spent).toBeCloseTo(5);
  });
  it("measures depth near the best price", () => {
    expect(depthUsd(asks)).toBeCloseTo(15.5 + 32 + 350);
    expect(depthUsd(asks, 0.02)).toBeCloseTo(15.5 + 32);
  });

  it("costs a share target across levels", () => {
    const r = costForShares(asks, 120); // 50 @ .31 + 70 @ .32
    expect(r.filled).toBe(true);
    expect(r.cost).toBeCloseTo(50 * 0.31 + 70 * 0.32);
  });
});
