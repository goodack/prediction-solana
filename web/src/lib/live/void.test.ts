import { describe, expect, it } from "vitest";
import { isVoid, payoutWithoutLeg, VOID_AFTER_SECS } from "./void";
import type { MarketState } from "../chain/pmamm";
import type { Fixture } from "../feeds/types";

const m = { resolved: false, endTs: 1_000, initialPriceBps: 5_000, parsed: { eventId: "1", kind: "1X2:H", label: "" } } as unknown as MarketState;
const f = (phase: Fixture["phase"]) => ({ id: "1", phase }) as Fixture;

describe("postponed matches (bookmaker rule)", () => {
  it("voids only after 48 h unplayed, and never on a missing feed or a played match", () => {
    expect(isVoid(m, f("postponed"), 1_000 + VOID_AFTER_SECS - 1)).toBe(false);
    expect(isVoid(m, f("postponed"), 1_000 + VOID_AFTER_SECS)).toBe(true);
    expect(isVoid(m, f("pre"), 1_000 + VOID_AFTER_SECS)).toBe(true); // rescheduled beyond 48 h
    expect(isVoid(m, f("FT"), 1_000 + VOID_AFTER_SECS)).toBe(false);
    expect(isVoid(m, f("2H"), 1_000 + VOID_AFTER_SECS)).toBe(false);
    expect(isVoid(m, undefined, 1_000 + VOID_AFTER_SECS)).toBe(false);
  });
  it("takes the void leg's odds out of the return, never below the stake", () => {
    // double at 1.90 × 1.90 (two 50% legs, 5% margin) → 3.61 × 10 = 36.1; void one → 19.0
    expect(payoutWithoutLeg(36_100_000, 10_000_000, 0.5)).toBe(19_000_000);
    expect(payoutWithoutLeg(12_000_000, 10_000_000, 0.2)).toBe(10_000_000);
  });
});
