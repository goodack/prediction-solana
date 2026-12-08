import { describe, expect, it } from "vitest";
import type { StateView } from "../state-types";
import { somethingLive } from "./poll";

const NOW = 1_800_000_000;
const st = (fixtures: unknown[]) => ({ serverTime: NOW, fixtures }) as unknown as StateView;
const m = (status: string, endTs = NOW + 86_400) => ({ status, endTs });

describe("somethingLive", () => {
  it("polls fast until the first state arrives", () => expect(somethingLive(null)).toBe(true));
  it("is quiet with only pre-match markets", () => expect(somethingLive(st([{ phase: "pre", markets: [m("open")] }]))).toBe(false));
  it("is live with an in-play game that has markets", () => expect(somethingLive(st([{ phase: "2H", markets: [m("open", NOW + 200)] }]))).toBe(true));
  it("ignores in-play games without markets", () => expect(somethingLive(st([{ phase: "2H", markets: [] }]))).toBe(false));
  it("is live with a suspended market", () => expect(somethingLive(st([{ phase: "pre", markets: [m("suspended")] }]))).toBe(true));
  it("is live just before a market closes", () => expect(somethingLive(st([{ phase: "pre", markets: [m("open", NOW + 90)] }]))).toBe(true));
});
