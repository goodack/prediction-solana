import { describe, expect, it } from "vitest";
import type { MarketState } from "../chain/pmamm";
import type { Fixture } from "../feeds/types";
import { isHot } from "./tick";

const NOW = 1_800_000_000;
const fx = (id: string, phase: string, kickoffUnix = NOW + 86_400) => ({ id, phase, kickoff: new Date(kickoffUnix * 1000).toISOString() }) as unknown as Fixture;
const mk = (eventId: string, endTs: number, extra: Partial<MarketState> = {}) =>
  ({ address: `m-${eventId}-${endTs}`, parsed: { eventId, kind: "1X2:H", label: "" }, endTs, resolved: false, suspended: false, ...extra }) as unknown as MarketState;
const none = new Set<string>();

describe("isHot", () => {
  it("is idle with only tomorrow's pre-match markets", () => {
    expect(isHot(NOW, [fx("A", "pre")], [mk("A", NOW + 86_400)], none, false)).toBe(false);
  });

  it("is hot while a game we have markets on is in play (incl. half-time)", () => {
    for (const phase of ["1H", "HT", "2H", "live"]) expect(isHot(NOW, [fx("A", phase, NOW - 600)], [mk("A", NOW + 300)], none, false)).toBe(true);
  });

  it("ignores in-play games we neither price nor would open in-play markets on", () => {
    expect(isHot(NOW, [fx("B", "2H", NOW - 3000)], [mk("A", NOW + 86_400)], none, false)).toBe(false);
  });

  it("is hot for a live game the loop is about to open in-play markets on", () => {
    expect(isHot(NOW, [fx("B", "2H", NOW - 3000)], [], new Set(["B"]), false)).toBe(true);
  });

  it("is hot just before a kick-off or market close, not long before", () => {
    expect(isHot(NOW, [fx("A", "pre", NOW + 60)], [mk("A", NOW + 60)], none, false)).toBe(true);
    expect(isHot(NOW, [fx("A", "pre", NOW + 3600)], [mk("A", NOW + 3600)], none, false)).toBe(false);
  });

  it("is hot right after a late kick-off ESPN still shows as pre", () => {
    expect(isHot(NOW, [fx("A", "pre", NOW - 30)], [mk("A", NOW - 30)], none, false)).toBe(true);
  });

  it("is hot whenever the tick acted", () => {
    expect(isHot(NOW, [], [], none, true)).toBe(true);
  });

  it("does not count settled markets", () => {
    expect(isHot(NOW, [fx("A", "1H", NOW - 600)], [mk("A", NOW + 60, { resolved: true })], none, false)).toBe(false);
  });
});
