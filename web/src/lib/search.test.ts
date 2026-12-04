import { describe, expect, it } from "vitest";
import { bestScore, matchScore } from "./search";

const teams = ["Manchester United", "Manchester City", "Mammoth", "Milwaukee Bucks", "Chelsea", "Liverpool", "Paris Saint-Germain", "Atlético Madrid", "Arsenal", "Leeds United"];
const rank = (q: string) =>
  teams
    .map((t) => [t, matchScore(q, t)] as const)
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);

describe("lossy search", () => {
  it("shows results from the first letter", () => {
    const r = rank("m");
    for (const t of ["Manchester United", "Manchester City", "Mammoth", "Milwaukee Bucks", "Atlético Madrid"]) expect(r).toContain(t);
    expect(r).not.toContain("Chelsea");
  });
  it("puts names that start with the query first", () => {
    expect(rank("ma").slice(0, 3)).toEqual(["Manchester United", "Manchester City", "Mammoth"]);
    expect(rank("chel")[0]).toBe("Chelsea");
  });
  it("matches any word, initials and accents", () => {
    expect(rank("united")).toEqual(["Manchester United", "Leeds United"]);
    expect(rank("mu")[0]).toBe("Manchester United");
    expect(rank("psg")[0]).toBe("Paris Saint-Germain");
    expect(rank("atletico")[0]).toBe("Atlético Madrid");
  });
  it("forgives missing letters and typos", () => {
    expect(rank("mnchster")).toContain("Manchester United");
    expect(rank("liverpol")[0]).toBe("Liverpool");
    expect(rank("arsneal")[0]).toBe("Arsenal");
    expect(rank("chlesea")[0]).toBe("Chelsea");
  });
  it("doesn't match nonsense", () => {
    expect(rank("zzq")).toEqual([]);
  });
  it("scores the best of several names", () => {
    expect(bestScore("man u", ["Manchester United", "Man United", "MUN"])).toBeGreaterThan(0);
  });
});
