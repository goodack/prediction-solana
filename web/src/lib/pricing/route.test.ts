import { describe, expect, it } from "vitest";
import { pickRoute, polyOffered, polySane } from "./route";

describe("liquidity router", () => {
  it("tags the source and offers the better price", () => {
    expect(pickRoute(2.1, null)).toMatchObject({ tag: "Accana", best: "accana", odds: 2.1 });
    expect(pickRoute(null, 2.2)).toMatchObject({ tag: "Polymarket depth", best: "polymarket", odds: 2.2 });
    expect(pickRoute(2.1, 2.25)).toMatchObject({ tag: "Best of both", best: "polymarket", odds: 2.25 });
    expect(pickRoute(2.3, 2.25)).toMatchObject({ tag: "Best of both", best: "accana", odds: 2.3 });
    expect(pickRoute(2.2, 2.2)?.best).toBe("accana");
    expect(pickRoute(null, null)).toBeNull();
    expect(pickRoute(1, 0.9)).toBeNull();
  });
  it("prices a Polymarket fill with the house margin, rounded down", () => {
    // 25 USDC buys 58.14 shares at 0.43 → 2.3256 → × 0.98 = 2.279 → 2.27
    expect(polyOffered(25 / 0.43, 25)).toBe(2.27);
  });
  it("refuses Polymarket prices far from our own fair price (wrong mapping, stale book)", () => {
    expect(polySane(0.43, 0.39)).toBe(true);
    expect(polySane(0.7, 0.39)).toBe(false);
    expect(polySane(0.995, 0.95)).toBe(false);
  });
});
