import { describe, expect, it } from "vitest";
import type { Fixture } from "./types";
import { parseReplayId, replayFixtureId } from "./replay";
import { clockToSecs, parseUsSummary, usReplayAt, usReplayDurationSecs } from "./usreplay";

const team = (id: string, name: string) => ({ id, name, short: name, abbr: name.slice(0, 3).toUpperCase(), logo: "" });
const final: Fixture = {
  id: "nfl:1", espnId: "1", league: "nfl", sport: "football", leagueName: "NFL", leagueLogo: "", kickoff: "2026-12-06T18:00:00Z",
  home: team("1", "Bears"), away: team("2", "Jaguars"), phase: "FT", minute: 0, clock: "Final", score: { home: 7, away: 3 }, goals: [],
};
const play = (id: string, period: number, clock: string, home: number, away: number) => ({ id, period: { number: period }, clock: { displayValue: clock }, homeScore: home, awayScore: away });
const summary = {
  drives: { previous: [{ plays: [play("a", 1, "15:00", 0, 0), play("b", 1, "5:00", 0, 3), play("c", 3, "10:00", 7, 3), play("d", 4, "0:00", 7, 3)] }] },
  winprobability: [{ playId: "a", homeWinPercentage: 0.55 }, { playId: "b", homeWinPercentage: 0.45 }, { playId: "c", homeWinPercentage: 0.8 }],
  pickcenter: [{ overUnder: 42.5 }],
};

describe("US replays", () => {
  it("keeps the league in the replay id", () => {
    const id = replayFixtureId({ espnId: "401873100", startUnix: 100, speed: 4, league: "nfl" });
    expect(id).toBe("Rnfl-401873100@100x4");
    expect(parseReplayId(id)).toEqual({ espnId: "401873100", startUnix: 100, speed: 4, league: "nfl" });
    expect(parseReplayId("R401879213@100x3")).toEqual({ espnId: "401879213", startUnix: 100, speed: 3 });
  });

  it("parses clocks", () => {
    expect(clockToSecs("7:04")).toBe(424);
    expect(clockToSecs("34.5")).toBe(34.5);
  });

  it("replays score, clock, breaks and win probability on the game clock", () => {
    const src = parseUsSummary(summary, final)!;
    expect(src.preHome).toBe(0.55);
    expect(src.totalLine).toBe(42.5);
    const r = { espnId: "1", startUnix: 1000, speed: 4, league: "nfl" };
    expect(usReplayAt(src, r, 900).phase).toBe("pre");
    const early = usReplayAt(src, r, 1000 + 60); // 4 game-min in
    expect(early).toMatchObject({ phase: "live", period: 1, score: { home: 0, away: 0 }, winProb: 0.55 });
    expect(early.clockSecs).toBe(660);
    expect(early.periods).toEqual({ home: [0], away: [0] }); // no spoilers from later in the quarter
    const fg = usReplayAt(src, r, 1000 + 160); // 10:40 game-min in: after the 5:00 field goal
    expect(fg).toMatchObject({ score: { home: 0, away: 3 }, winProb: 0.45 });
    const brk = usReplayAt(src, r, 1000 + 225 + 10); // just after Q1 (225 s real)
    expect(brk).toMatchObject({ inBreak: true, detail: "End of 1st" });
    const end = usReplayAt(src, r, 1000 + usReplayDurationSecs(src, 4) + 1);
    expect(end).toMatchObject({ phase: "FT", score: { home: 7, away: 3 } });
  });
});
