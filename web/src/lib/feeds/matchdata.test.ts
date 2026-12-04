import { describe, expect, it } from "vitest";
import { layoutXI } from "./matchdata";

const xi = (spec: [number, string][]) => spec.map(([place, pos]) => ({ name: pos, short: pos, number: String(place), pos, place, subbedOut: false }));
const rowsOf = (out: { p: { pos: string }; x: number; y: number }[]) => {
  const byX = new Map<number, { pos: string; y: number }[]>();
  for (const o of out) byX.set(Math.round(o.x), [...(byX.get(Math.round(o.x)) ?? []), { pos: o.p.pos, y: o.y }]);
  return [...byX.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v.sort((a, b) => b.y - a.y).map((p) => p.pos));
};

describe("formation layout", () => {
  it("4-2-3-1 (ESPN labels the holding pair LM/RM)", () => {
    const out = layoutXI("4-2-3-1", xi([[1, "G"], [2, "RB"], [3, "LB"], [4, "LM"], [5, "CD-R"], [6, "CD-L"], [7, "AM-R"], [8, "RM"], [9, "F"], [10, "AM"], [11, "AM-L"]]));
    // rows from own goal, each listed right flank → left flank (home side: right = +y)
    expect(rowsOf(out)).toEqual([["G"], ["RB", "CD-R", "CD-L", "LB"], ["RM", "LM"], ["AM-R", "AM", "AM-L"], ["F"]]);
  });
  it("3-4-2-1 back three and wing-backs", () => {
    const out = layoutXI("3-4-2-1", xi([[1, "G"], [2, "RM"], [3, "LM"], [4, "CD-L"], [5, "CD"], [6, "CD-R"], [7, "CM-R"], [8, "CM-L"], [9, "F"], [10, "CF-R"], [11, "CF-L"]]));
    expect(rowsOf(out)).toEqual([["G"], ["CD-R", "CD", "CD-L"], ["RM", "CM-R", "CM-L", "LM"], ["CF-R", "CF-L"], ["F"]]);
  });
  it("4-4-2 two strikers", () => {
    const out = layoutXI("4-4-2", xi([[1, "G"], [2, "RB"], [3, "LB"], [4, "CM-R"], [5, "CD-R"], [6, "CD-L"], [7, "RM"], [8, "CM-L"], [9, "CF-L"], [10, "CF-R"], [11, "LM"]]));
    expect(rowsOf(out)).toEqual([["G"], ["RB", "CD-R", "CD-L", "LB"], ["RM", "CM-R", "CM-L", "LM"], ["CF-R", "CF-L"]]);
  });
  it("keeps everyone on the pitch and in their own half", () => {
    const out = layoutXI("4-3-3", xi([[1, "G"], [2, "RB"], [3, "LB"], [4, "DM"], [5, "CD-R"], [6, "CD-L"], [7, "RW"], [8, "CM-R"], [9, "F"], [10, "CM-L"], [11, "LW"]]));
    expect(out).toHaveLength(11);
    for (const o of out) {
      expect(o.x).toBeGreaterThan(0);
      expect(o.x).toBeLessThanOrEqual(52.5);
      expect(o.y).toBeGreaterThan(0);
      expect(o.y).toBeLessThan(68);
    }
  });
  it("falls back to depth bands when the formation is unknown", () => {
    const out = layoutXI("", xi([[1, "G"], [2, "RB"], [3, "LB"], [4, "CM"], [5, "CD"], [6, "CD"], [7, "RW"], [8, "CM"], [9, "F"], [10, "CM"], [11, "LW"]]));
    expect(out).toHaveLength(11);
  });
});
