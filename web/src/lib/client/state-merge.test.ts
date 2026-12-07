import { describe, expect, it } from "vitest";
import type { FixtureView } from "../state-types";
import { carryReplays } from "./state-merge";

const fx = (id: string, phase: string, replay = false) => ({ id, phase, ...(replay ? { replay: { startUnix: 0, speed: 3, sourceKickoff: "" } } : {}) }) as unknown as FixtureView;

describe("carryReplays", () => {
  const live = fx("R1@100x3", "1H", true);
  const real = fx("401", "pre");

  it("keeps a running replay that one poll dropped", () => {
    const seen = new Map<string, number>();
    const a = carryReplays(undefined, [live, real], seen, 0);
    const b = carryReplays(a, [real], seen, 2_500);
    expect(b.map((f) => f.id)).toEqual(["401", "R1@100x3"]);
  });

  it("lets it go once it has been missing past the grace period", () => {
    const seen = new Map<string, number>();
    let s = carryReplays(undefined, [live, real], seen, 0);
    for (let t = 2_500; t < 20_000; t += 2_500) s = carryReplays(s, [real], seen, t);
    expect(s.some((f) => f.id === live.id)).toBe(true);
    s = carryReplays(s, [real], seen, 20_000);
    expect(s.map((f) => f.id)).toEqual(["401"]);
  });

  it("does not carry finished replays or real fixtures", () => {
    const seen = new Map<string, number>();
    const done = fx("R2@100x3", "FT", true);
    const a = carryReplays(undefined, [done, real], seen, 0);
    expect(carryReplays(a, [], seen, 2_500)).toEqual([]);
  });

  it("uses the fresh copy whenever the server has it", () => {
    const seen = new Map<string, number>();
    const a = carryReplays(undefined, [live], seen, 0);
    const fresh = fx("R1@100x3", "2H", true);
    expect(carryReplays(a, [fresh], seen, 2_500)).toEqual([fresh]);
  });
});
