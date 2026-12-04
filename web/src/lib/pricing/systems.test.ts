import { describe, expect, it } from "vitest";
import { combos, systemCombos, systemsFor } from "./systems";

const count = (n: number, key: string) => systemCombos(n, systemsFor(n).find((s) => s.key === key)!).length;

describe("full-cover bets", () => {
  it("has the standard bet counts", () => {
    expect(count(3, "doubles")).toBe(3);
    expect(count(3, "trixie")).toBe(4);
    expect(count(3, "patent")).toBe(7);
    expect(count(4, "doubles")).toBe(6);
    expect(count(4, "trebles")).toBe(4);
    expect(count(4, "yankee")).toBe(11);
    expect(count(4, "lucky15")).toBe(15);
    expect(count(5, "canadian")).toBe(26);
    expect(count(5, "lucky31")).toBe(31);
  });
  it("offers nothing extra for a double", () => {
    expect(systemsFor(2)).toEqual([]);
  });
  it("never repeats a leg inside a combination", () => {
    for (const c of combos(5, 3)) expect(new Set(c).size).toBe(3);
  });
});
