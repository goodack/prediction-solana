import { describe, expect, it } from "vitest";
import { priceFromReserves } from "@pm-amm/sdk/math";
import { ammFor, goalWindow, suspensionPnl, windows } from "./sniping";

describe("suspension value", () => {
  it("builds a pm-AMM market at the right price and value", () => {
    const a = ammFor(0.25, 100);
    expect(priceFromReserves(a.x, a.y, a.l)).toBeCloseTo(0.25, 6);
    expect(0.25 * a.x + 0.75 * a.y).toBeCloseTo(100, 3);
  });
  it("a goal window: the pool gains if left alone, loses (never more than its seed) if sniped", () => {
    const g = goalWindow(0.25, 100);
    expect(g.untouched).toBeGreaterThan(0); // the pool holds more YES than NO
    expect(g.sniped).toBeLessThan(0);
    expect(g.sniped).toBeGreaterThanOrEqual(-100);
    // what the sniper takes is (almost exactly) what the pool gives up, less the fee it pays
    expect(g.sniperProfit).toBeLessThan(g.untouched - g.sniped);
    expect(g.sniperProfit).toBeGreaterThan(0.9 * (g.untouched - g.sniped)); // the rest is the 2% fee
  });
  it("tiles 10 windows per match and charges once per window with a goal", () => {
    expect(windows()).toHaveLength(10);
    const r = suspensionPnl([{ id: "1", label: "A v B", lambda: 2.7, goals: [12, 15, 88] }]);
    expect(r.rows[0].windowsWithGoal).toBe(2);
    expect(r.rows[0].poolOn).toBeGreaterThan(r.rows[0].poolOff);
  });
});
