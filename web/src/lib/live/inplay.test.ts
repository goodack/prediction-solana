import { describe, expect, it } from "vitest";
import type { MarketState } from "../chain/pmamm";
import type { Fixture } from "../feeds/types";
import { plan, type Action } from "./plan";
import { liveEligible, modelHomeWin, parseLiveLabel, remainingFrac, LIVE } from "./inplay";

const team = (id: string, name: string) => ({ id, name, short: name, abbr: name.slice(0, 3).toUpperCase(), logo: "" });

function game(over: Partial<Fixture> = {}): Fixture {
  return {
    id: "nfl:401873106",
    espnId: "401873106",
    league: "nfl",
    sport: "football",
    leagueName: "NFL",
    leagueLogo: "",
    kickoff: "2026-12-06T18:00:00Z",
    home: team("16", "Vikings"),
    away: team("29", "Panthers"),
    phase: "live",
    minute: 0,
    clock: "",
    score: { home: 0, away: 0 },
    goals: [],
    period: 1,
    clockSecs: 900,
    inBreak: false,
    ...over,
  };
}

/** In-memory chain that applies plan actions. */
function chain() {
  const markets: MarketState[] = [];
  const closed = new Set<string>();
  let n = 0;
  const apply = (now: number, actions: Action[]) => {
    for (const a of actions) {
      if (a.type === "create") {
        markets.push({
          address: `m${n++}`, marketId: "0", authority: "pda", name: "", parsed: { eventId: a.fixtureId, kind: a.kind, label: a.label },
          startTs: now, endTs: a.endTs, lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs: now, totalLpShares: "1",
          resolved: false, winningSide: 0, initialPriceBps: a.priceBps, price: a.priceBps / 10_000, suspended: false,
        });
      } else if (a.type === "reprice") {
        Object.assign(markets.find((x) => x.address === a.market)!, { price: a.target, lastAccrualTs: now });
      } else {
        const m = markets.find((x) => x.address === a.market)!;
        if (a.type === "suspend") Object.assign(m, { suspended: true, lastAccrualTs: now, price: null });
        if (a.type === "resolve") Object.assign(m, { resolved: true, winningSide: a.side === "yes" ? 1 : 2 });
        if (a.type === "winddown") closed.add(m.address);
      }
    }
  };
  return { markets, closed, apply };
}

const T0 = 1_765_044_000;
const run = (c: ReturnType<typeof chain>, now: number, f: Fixture, home = 0.6) => {
  const actions = plan({ now, fixtures: [f], markets: c.markets, closed: c.closed, fair: new Map(), liveFair: new Map([[f.id, { home, source: "espn" as const }]]) });
  c.apply(now, actions);
  return actions;
};
const lw = (c: ReturnType<typeof chain>) => c.markets.filter((m) => m.parsed!.kind.startsWith("LW:"));

describe("in-play To win (US sports)", () => {
  it("opens a segment at the live price on an auto league", () => {
    const c = chain();
    const a = run(c, T0, game(), 0.62);
    const create = a.find((x) => x.type === "create");
    expect(create).toMatchObject({ kind: `LW:${Math.floor(T0 / 60)}`, label: "0-0@1", priceBps: 6200 });
    expect(lw(c)).toHaveLength(1);
    // no second segment while one is open
    expect(run(c, T0 + 3, game(), 0.62).some((x) => x.type === "create")).toBe(false);
  });

  it("suspends on a score, waits out the cool-down, then reopens at the new score", () => {
    const c = chain();
    run(c, T0, game());
    const scored = game({ score: { home: 7, away: 0 }, clockSecs: 500 });
    const a = run(c, T0 + 120, scored, 0.75);
    expect(a).toContainEqual(expect.objectContaining({ type: "suspend", reason: "score" }));
    expect(a.some((x) => x.type === "create")).toBe(false);
    expect(run(c, T0 + 130, scored, 0.75).some((x) => x.type === "create")).toBe(false); // cooling down
    const b = run(c, T0 + 120 + LIVE.cooldownSecs + 1, scored, 0.75);
    expect(b.find((x) => x.type === "create")).toMatchObject({ label: "7-0@1", priceBps: 7500 });
    expect(lw(c).filter((m) => !m.suspended)).toHaveLength(1);
  });

  it("reprices the open segment when the live price drifts without a score", () => {
    const c = chain();
    run(c, T0, game(), 0.6);
    const a = run(c, T0 + 30, game({ clockSecs: 700 }), 0.66);
    expect(a).toContainEqual(expect.objectContaining({ type: "reprice", target: 0.66 }));
    // within the band: leave it
    expect(run(c, T0 + 60, game({ clockSecs: 650 }), 0.67).some((x) => x.type === "reprice")).toBe(false);
  });

  it("basketball: scores don't suspend; the end of a quarter does", () => {
    const c = chain();
    const nba = (o: Partial<Fixture>) => game({ id: "nba:1", league: "nba", sport: "basketball", period: 1, clockSecs: 720, ...o });
    run(c, T0, nba({}));
    expect(run(c, T0 + 30, nba({ score: { home: 2, away: 0 }, clockSecs: 690 })).some((x) => x.type === "suspend")).toBe(false);
    const a = run(c, T0 + 900, nba({ score: { home: 28, away: 25 }, clockSecs: 0, inBreak: true }));
    expect(a).toContainEqual(expect.objectContaining({ type: "suspend", reason: "period-end" }));
    // no new segment during the break
    expect(run(c, T0 + 1000, nba({ score: { home: 28, away: 25 }, clockSecs: 0, inBreak: true })).some((x) => x.type === "create")).toBe(false);
    const b = run(c, T0 + 1100, nba({ score: { home: 28, away: 25 }, period: 2, clockSecs: 720 }));
    expect(b.find((x) => x.type === "create")).toMatchObject({ label: "28-25@2" });
  });

  it("suspends when the result is near-certain and doesn't reopen", () => {
    const c = chain();
    run(c, T0, game(), 0.9);
    const a = run(c, T0 + 60, game({ period: 4, clockSecs: 60, score: { home: 0, away: 0 } }), 0.97);
    expect(a).toContainEqual(expect.objectContaining({ type: "suspend", reason: "near-certain" }));
    expect(run(c, T0 + 200, game({ period: 4, clockSecs: 30 }), 0.98).some((x) => x.type === "create")).toBe(false);
  });

  it("settles every segment on the final result once each has ended", () => {
    const c = chain();
    run(c, T0, game());
    run(c, T0 + 200, game({ score: { home: 0, away: 3 } }), 0.45);
    run(c, T0 + 240, game({ score: { home: 0, away: 3 } }), 0.45);
    expect(lw(c)).toHaveLength(2);
    const fin = game({ phase: "FT", score: { home: 10, away: 3 } });
    const a = run(c, T0 + 400, fin);
    expect(a).toContainEqual(expect.objectContaining({ type: "suspend", reason: "full-time" }));
    expect(a.some((x) => x.type === "resolve")).toBe(false); // before end_ts
    const late = Math.max(...lw(c).map((m) => m.endTs)) + 1;
    const b = run(c, late, fin);
    const res = b.filter((x) => x.type === "resolve");
    expect(res).toHaveLength(2);
    expect(res.every((x) => x.type === "resolve" && x.side === "yes")).toBe(true);
  });

  it("takes the liquidity back when a segment expires, then opens a fresh one", () => {
    const c = chain();
    run(c, T0, game());
    const end = lw(c)[0].endTs;
    const a = run(c, end, game({ period: 2, clockSecs: 300 }));
    expect(a).toContainEqual(expect.objectContaining({ type: "suspend", reason: "expired" }));
    const b = run(c, end + LIVE.cooldownSecs + 61, game({ period: 2, clockSecs: 200 }));
    expect(b.some((x) => x.type === "create")).toBe(true);
  });

  it("an NFL tie settles NO", () => {
    const c = chain();
    run(c, T0, game());
    const fin = game({ phase: "FT", score: { home: 20, away: 20 } });
    run(c, T0 + 10, fin);
    const b = run(c, T0 + 100_000, fin);
    expect(b).toContainEqual(expect.objectContaining({ type: "resolve", side: "no" }));
  });

  it("caps auto games but always keeps games with markets", () => {
    const fs = Array.from({ length: 9 }, (_, i) => game({ id: `nba:${i}`, league: "nba", sport: "basketball", kickoff: `2026-12-06T0${i}:00:00Z` }));
    const ids = liveEligible(fs, (id) => id === "nba:8", () => true, 6);
    expect(ids.size).toBe(6);
    expect(ids.has("nba:8")).toBe(true);
    expect(ids.has("nba:0")).toBe(true);
    expect(liveEligible(fs, () => false, () => false, 6).size).toBe(0);
  });

  it("doesn't touch soccer or non-live games", () => {
    const c = chain();
    expect(run(c, T0, game({ phase: "pre" })).some((x) => x.type === "create" && x.kind.startsWith("LW:"))).toBe(false);
    expect(run(c, T0, game({ sport: "soccer", league: "epl", phase: "1H" })).some((x) => x.type === "create" && x.kind.startsWith("LW:"))).toBe(false);
  });
});

describe("live model", () => {
  it("time left and win probability behave", () => {
    expect(remainingFrac(game({ period: 1, clockSecs: 900 }))).toBeCloseTo(1);
    expect(remainingFrac(game({ period: 3, clockSecs: 450 }))).toBeCloseTo(0.375);
    const early = modelHomeWin(game({ score: { home: 7, away: 0 } }), 0.5);
    const late = modelHomeWin(game({ score: { home: 7, away: 0 }, period: 4, clockSecs: 60 }), 0.5);
    expect(early).toBeGreaterThan(0.6);
    expect(late).toBeGreaterThan(0.95);
    expect(modelHomeWin(game(), 0.7)).toBeCloseTo(0.7, 1);
    expect(parseLiveLabel("17-0@2")).toEqual({ home: 17, away: 0, period: 2 });
  });
});
