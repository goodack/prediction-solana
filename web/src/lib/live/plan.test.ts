import { describe, expect, it } from "vitest";
import type { FairPrices } from "../feeds/fair";
import type { MarketState } from "../chain/pmamm";
import type { Fixture } from "../feeds/types";
import { replayAt, replayDurationSecs, type ReplayId } from "../feeds/replay";
import { goalInWindow, parseWindowLabel, plan, type Action } from "./plan";
import { prematchOpensAt } from "../schedule";
import { planAutoReplay, slotTimes } from "./autoreplay";

const team = (id: string, name: string) => ({ id, name, short: name, abbr: name.slice(0, 3).toUpperCase(), logo: "" });

// A finished match: Chelsea 2-1 Liverpool, goals 23' (H), 45'+1' (A), 67' (H)
const source: Fixture = {
  id: "401879213",
  espnId: "401879213",
  league: "epl",
  sport: "soccer",
  leagueName: "Premier League",
  leagueLogo: "",
  kickoff: "2026-11-28T15:00:00Z",
  home: team("363", "Chelsea"),
  away: team("364", "Liverpool"),
  phase: "FT",
  minute: 90,
  clock: "FT",
  score: { home: 2, away: 1 },
  goals: [
    { minute: 23, display: "23'", side: "home" },
    { minute: 45, display: "45'+1'", side: "away" },
    { minute: 67, display: "67'", side: "home" },
  ],
};

const fair = new Map([["X", { home: 0.45, draw: 0.27, away: 0.28, over25: 0.55, source: "model" as const }]]);

/** Fake chain: applies actions to an in-memory market list. */
function simulate(r: ReplayId, step = 5) {
  const markets: MarketState[] = [];
  const closed = new Set<string>();
  const log: { t: number; minute: number; a: Action }[] = [];
  let n = 0;
  const end = r.startUnix + replayDurationSecs(r.speed) + 900;
  for (let now = r.startUnix - 1800; now < end; now += step) {
    const f = replayAt(source, r, now);
    fair.set(f.id, fair.get("X")!);
    const actions = plan({ now, fixtures: [f], markets, closed, fair, speed: () => r.speed });
    for (const a of actions) {
      log.push({ t: now, minute: f.minute, a });
      if (a.type === "create") {
        markets.push({
          address: `m${n++}`, marketId: "0", authority: "pda", name: "", parsed: { eventId: a.fixtureId, kind: a.kind, label: a.label },
          startTs: now, endTs: a.endTs, lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs: now, totalLpShares: "1",
          resolved: false, winningSide: 0, initialPriceBps: a.priceBps, price: a.priceBps / 10_000, suspended: false,
        });
      } else {
        const m = markets.find((x) => x.address === a.market)!;
        if (a.type === "suspend") Object.assign(m, { suspended: true, lastAccrualTs: now, price: null });
        if (a.type === "resolve") Object.assign(m, { resolved: true, winningSide: a.side === "yes" ? 1 : 2 });
        if (a.type === "winddown") closed.add(m.address);
      }
    }
  }
  return { markets, log, closed };
}

describe("goal windows", () => {
  it("windows that contain a goal resolve YES (incl. added time)", () => {
    const g = source.goals;
    expect(goalInWindow(g, { start: 20, end: 30, home: 0, away: 0 })).toBe(true);
    expect(goalInWindow(g, { start: 24, end: 34, home: 1, away: 0 })).toBe(false);
    expect(goalInWindow(g, { start: 40, end: 45, home: 1, away: 0 })).toBe(true); // 45'+1'
    expect(goalInWindow(g, { start: 46, end: 56, home: 1, away: 1 })).toBe(false);
  });
});

describe("replayed match through the planner", () => {
  const r: ReplayId = { espnId: "401879213", startUnix: 1_800_000_000, speed: 6 };
  const { markets, log, closed } = simulate(r);
  const kinds = markets.map((m) => m.parsed!.kind);

  it("opens the four pre-match markets and closes them at kick-off", () => {
    for (const k of ["1X2:H", "1X2:D", "1X2:A", "OU25"]) expect(kinds).toContain(k);
    const ko = log.filter((l) => l.a.type === "suspend" && l.a.reason === "kick-off");
    expect(ko).toHaveLength(4);
    // liquidity comes out in the last 90 s before kick-off; trading ends on-chain at kick-off
    expect(Math.min(...ko.map((l) => l.t))).toBeGreaterThanOrEqual(r.startUnix - 95);
    const pre = markets.filter((m) => !m.parsed!.kind.startsWith("GW:"));
    for (const m of pre) expect(m.endTs).toBe(r.startUnix);
  });

  it("suspends the open window on each goal, then reopens after a cool-down", () => {
    const goals = log.filter((l) => l.a.type === "suspend" && l.a.reason === "goal");
    expect(goals.length).toBe(3);
    for (const g of goals) {
      const next = log.find((l) => l.t > g.t && l.a.type === "create" && l.a.kind.startsWith("GW:"));
      expect(next).toBeDefined();
      expect(next!.t - g.t).toBeGreaterThan(0);
    }
  });

  it("never has two windows open at once (overlap lock)", () => {
    for (const l of log.filter((x) => x.a.type === "create" && x.a.kind.startsWith("GW:"))) {
      const openAtT = markets.filter(
        (m) => m.parsed!.kind.startsWith("GW:") && m.startTs < l.t && !log.some((s) => s.t <= l.t && s.a.type === "suspend" && "market" in s.a && s.a.market === m.address),
      );
      expect(openAtT.length).toBe(0);
    }
  });

  it("resolves every market correctly and winds them all down", () => {
    const res = (k: string) => markets.find((m) => m.parsed!.kind === k)!.winningSide;
    expect(res("1X2:H")).toBe(1); // Chelsea won 2-1
    expect(res("1X2:D")).toBe(2);
    expect(res("1X2:A")).toBe(2);
    expect(res("OU25")).toBe(1); // 3 goals
    const windows = markets.filter((m) => m.parsed!.kind.startsWith("GW:"));
    expect(windows.length).toBeGreaterThanOrEqual(8);
    for (const w of windows) {
      expect(w.resolved).toBe(true);
      expect(w.winningSide).toBe(goalInWindow(source.goals, parseWindowLabel(w.parsed!.label)!) ? 1 : 2);
    }
    expect(windows.filter((w) => w.winningSide === 1).length).toBe(3);
    expect(closed.size).toBe(markets.length);
  });

  it("is idempotent: re-planning the same state yields the same creates", () => {
    const now = r.startUnix + 600;
    const f = replayAt(source, r, now);
    const a1 = plan({ now, fixtures: [f], markets: [], closed: new Set(), fair, speed: () => 6 });
    const a2 = plan({ now, fixtures: [f], markets: [], closed: new Set(), fair, speed: () => 6 });
    expect(a1.map((a) => a.type === "create" && a.kind)).toEqual(a2.map((a) => a.type === "create" && a.kind));
  });
});

describe("repricer", () => {
  const f = { ...source, id: "P1", phase: "pre" as const, minute: 0, clock: "", score: { home: 0, away: 0 }, goals: [], kickoff: "2030-01-01T15:00:00Z" };
  const now = Math.floor(new Date(f.kickoff).getTime() / 1000) - 7200;
  const mk = (kind: string, price: number, lastAccrualTs: number): MarketState => ({
    address: kind, marketId: "0", authority: "pda", name: "", parsed: { eventId: "P1", kind, label: "" }, startTs: 0, endTs: now + 9999,
    lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs, totalLpShares: "1", resolved: false, winningSide: 0, initialPriceBps: 4500, price, suspended: false,
  });
  const fairNow = new Map([["P1", { home: 0.45, draw: 0.27, away: 0.28, over25: 0.55, source: "polymarket" as const }]]);
  const fairSeed = new Map([["P1", fairNow.get("P1")!]]);
  it("pulls a drifted, quiet market back to fair and leaves busy or close ones alone", () => {
    const markets = [mk("1X2:H", 0.56, now - 600), mk("1X2:D", 0.29, now - 600), mk("1X2:A", 0.18, now - 30), mk("OU25", 0.55, now - 600)];
    const acts = plan({ now, fixtures: [f], markets, closed: new Set(), fair: fairSeed, fairNow }).filter((a) => a.type === "reprice");
    expect(acts.map((a) => "market" in a && a.market)).toEqual(["1X2:H"]);
  });
  it("never reprices on model prices", () => {
    const model = new Map([["P1", { ...fairNow.get("P1")!, source: "model" as const }]]);
    const acts = plan({ now, fixtures: [f], markets: [mk("1X2:H", 0.7, now - 600)], closed: new Set(), fair: fairSeed, fairNow: model });
    expect(acts.some((a) => a.type === "reprice")).toBe(false);
  });
});

describe("overlap guard", () => {
  it("closes the older of two open windows", () => {
    const r: ReplayId = { espnId: "401879213", startUnix: 1_800_000_000, speed: 6 };
    const now = r.startUnix + 200;
    const f = replayAt(source, r, now);
    const w = (addr: string, kind: string): MarketState => ({
      address: addr, marketId: "0", authority: "pda", name: "", parsed: { eventId: f.id, kind, label: "18-28@0-0" }, startTs: 0, endTs: now + 600,
      lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs: now - 20, totalLpShares: "1", resolved: false, winningSide: 0, initialPriceBps: 2500, price: 0.25, suspended: false,
    });
    const acts = plan({ now, fixtures: [f], markets: [w("old", "GW:100"), w("new", "GW:101")], closed: new Set(), fair, speed: () => 6 });
    expect(acts.filter((a) => a.type === "suspend").map((a) => "market" in a && a.market)).toEqual(["old"]);
    expect(acts.some((a) => a.type === "create")).toBe(false);
  });
});

describe("review fixes", () => {
  it("opens markets 48 h ahead, so a weekend acca can be built on Friday evening", () => {
    expect(new Date(prematchOpensAt("2026-12-05T12:30:00Z") * 1000).toISOString()).toBe("2026-12-03T12:30:00.000Z");
    expect(prematchOpensAt("2026-12-06T16:30:00Z")).toBeLessThan(Date.UTC(2026, 11, 4, 19) / 1000);
  });
  it("never opens a goal window in first-half added time", () => {
    const r: ReplayId = { espnId: "401879213", startUnix: 1_800_000_000, speed: 6 };
    const now = r.startUnix + Math.round((46 * 60) / 6); // 46th timeline minute = 45'+1'
    const f = replayAt(source, r, now);
    expect(f.phase).toBe("1H");
    const acts = plan({ now, fixtures: [f], markets: [], closed: new Set(), fair, speed: () => 6 });
    expect(acts.some((a) => a.type === "create" && a.kind.startsWith("GW:"))).toBe(false);
  });
  it("never resolves a real fixture's market as an orphan when its fixture is missing", () => {
    const m = (eventId: string): MarketState => ({
      address: eventId, marketId: "0", authority: "pda", name: "", parsed: { eventId, kind: "1X2:H", label: "" }, startTs: 0, endTs: 1000,
      lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs: 0, totalLpShares: "1", resolved: false, winningSide: 0, initialPriceBps: 4500, price: 0.45, suspended: false,
    });
    const acts = plan({ now: 999_999, fixtures: [], markets: [m("401879213"), m("nba:401909450"), m("laliga:740001"), m("R1@2x3"), m("tabc")], closed: new Set(), fair });
    expect(acts.filter((a) => a.type === "resolve").map((a) => "market" in a && a.market)).toEqual(["tabc"]);
  });
});

describe("scheduled replays", () => {
  const slots = slotTimes(Date.UTC(2026, 11, 4, 12) / 1000, "19:00,21:00");
  it("computes CET slots", () => {
    expect(new Date(slots[0] * 1000).toISOString()).toBe("2026-12-04T18:00:00.000Z");
  });
  const done = (id: string, ko: string, goals: number): Fixture => ({ ...source, id, espnId: id, kickoff: ko, goals: source.goals.slice(0, goals) });
  const recent = [done("1", "2026-12-02T19:30Z", 3), done("2", "2026-12-02T20:15Z", 2), done("3", "2026-12-03T20:00Z", 1)];
  it("schedules two replays 8-20 minutes before a slot", () => {
    const p = planAutoReplay(slots[0] - 15 * 60, recent, [], slots)!;
    expect(p.ids).toHaveLength(2);
    expect(p.ids[0]).toMatch(new RegExp(`@${slots[0]}x3$`));
    expect(planAutoReplay(slots[0] - 30 * 60, recent, [], slots)).toBeNull();
  });
  it("yields to real football and never double-schedules", () => {
    const real = { ...source, id: "9", espnId: "9", phase: "pre" as const, kickoff: new Date((slots[0] + 3600) * 1000).toISOString() };
    expect(planAutoReplay(slots[0] - 15 * 60, [...recent, real], [], slots)).toBeNull();
    const m = { parsed: { eventId: `R1@${slots[0]}x3`, kind: "1X2:H", label: "" } } as MarketState;
    expect(planAutoReplay(slots[0] - 15 * 60, recent, [m], slots)).toBeNull();
  });
});

describe("tiered seeding", () => {
  const f = { ...source, id: "S1", phase: "pre" as const, minute: 0, clock: "", score: { home: 0, away: 0 }, goals: [], kickoff: "2030-01-04T15:00:00Z" };
  const ko = Math.floor(new Date(f.kickoff).getTime() / 1000);
  const fairS = new Map([["S1", { home: 0.45, draw: 0.27, away: 0.28, over25: 0.55, source: "polymarket" as const }]]);
  it("seeds thinly two days out", () => {
    const acts = plan({ now: ko - 40 * 3600, fixtures: [f], markets: [], closed: new Set(), fair: fairS });
    const creates = acts.filter((a) => a.type === "create");
    expect(creates).toHaveLength(4);
    for (const c of creates) expect(c.type === "create" && c.seed).toBe(40_000_000n);
  });
  it("tops up to full depth in the last six hours", () => {
    const m = (kind: string): MarketState => ({
      address: kind, marketId: "0", authority: "pda", name: "", parsed: { eventId: "S1", kind, label: "" }, startTs: 0, endTs: ko,
      lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs: ko - 9000, totalLpShares: "1", resolved: false, winningSide: 0, initialPriceBps: 4500, price: 0.45, suspended: false,
    });
    const markets = ["1X2:H", "1X2:D", "1X2:A", "OU25"].map(m);
    const costBasis = new Map([["1X2:H", 40_000_000n], ["1X2:D", 40_000_000n], ["1X2:A", 120_000_000n], ["OU25", 100_000_000n]]);
    const acts = plan({ now: ko - 5 * 3600, fixtures: [f], markets, closed: new Set(), fair: fairS, costBasis }).filter((a) => a.type === "topup");
    expect(acts.map((a) => a.type === "topup" && [a.market, a.amount])).toEqual([["1X2:H", 80_000_000n], ["1X2:D", 80_000_000n]]);
  });
});

describe("other sports", () => {
  const nba: Fixture = {
    ...source, id: "nba:401810001", espnId: "401810001", league: "nba", sport: "basketball", leagueName: "NBA", leagueLogo: "",
    phase: "pre", minute: 0, clock: "", score: { home: 0, away: 0 }, goals: [], kickoff: "2030-01-04T01:00:00Z",
  };
  const ko = Math.floor(new Date(nba.kickoff).getTime() / 1000);
  const fairN = new Map([[nba.id, { home: 0.6, draw: 0, away: 0.4, over25: 0.5, totalLine: 226.5, source: "polymarket" as const }]]);
  const mk = (kind: string, label: string, extra: Partial<MarketState> = {}): MarketState => ({
    address: kind, marketId: "0", authority: "pda", name: "", parsed: { eventId: nba.id, kind, label }, startTs: 0, endTs: ko,
    lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs: 0, totalLpShares: "1", resolved: false, winningSide: 0, initialPriceBps: 5000, price: 0.5, suspended: false, ...extra,
  });
  it("opens other covered leagues automatically inside their window, only on Polymarket prices", () => {
    const creates = (now: number, fair: Map<string, FairPrices>) => plan({ now, fixtures: [nba], markets: [], closed: new Set(), fair }).filter((a) => a.type === "create");
    expect(creates(ko - 13 * 3600, fairN)).toHaveLength(0); // NBA opens 12 h ahead
    expect(creates(ko - 10 * 3600, fairN).map((a) => a.type === "create" && a.kind)).toEqual(["ML:H", "ML:A", "TOT"]);
    const modelOnly = new Map([...fairN].map(([k, v]) => [k, { ...v, source: "model" as const }]));
    expect(creates(ko - 10 * 3600, modelOnly)).toHaveLength(0); // our generic model isn't enough
    const college = { ...nba, league: "cbb", id: "cbb:1" };
    expect(plan({ now: ko - 10 * 3600, fixtures: [college], markets: [], closed: new Set(), fair: new Map([["cbb:1", [...fairN.values()][0]]]) }).filter((a) => a.type === "create")).toHaveLength(0);
  });
  it("completes moneyline + total once betting has been opened on demand", () => {
    const acts = plan({ now: ko - 10 * 3600, fixtures: [nba], markets: [mk("ML:H", "Lakers")], closed: new Set(), fair: fairN }).filter((a) => a.type === "create");
    expect(acts.map((a) => a.type === "create" && [a.kind, a.label])).toEqual([["ML:A", nba.away.short], ["TOT", "226.5"]]);
  });
  it("settles moneyline and totals at full time; no goal windows in play", () => {
    const live = { ...nba, phase: "live" as const };
    expect(plan({ now: ko + 600, fixtures: [live], markets: [], closed: new Set(), fair: fairN }).some((a) => a.type === "create")).toBe(false);
    const ft = { ...nba, phase: "FT" as const, score: { home: 110, away: 118 } };
    const ms = [mk("ML:H", "x", { suspended: true }), mk("ML:A", "y", { suspended: true }), mk("TOT", "226.5", { suspended: true })];
    const res = plan({ now: ko + 9000, fixtures: [ft], markets: ms, closed: new Set(), fair: fairN }).filter((a) => a.type === "resolve");
    expect(res.map((a) => a.type === "resolve" && [a.market, a.side])).toEqual([["ML:H", "no"], ["ML:A", "yes"], ["TOT", "yes"]]);
  });
});

describe("in-play scope", () => {
  it("doesn't open goal windows on a live match in a non-flagship league with no markets", () => {
    const r: ReplayId = { espnId: "1", startUnix: 1_800_000_000, speed: 1 };
    const live = { ...replayAt(source, r, r.startUnix + 600), id: "lal:999", league: "lal", replay: undefined };
    const acts = plan({ now: r.startUnix + 600, fixtures: [live], markets: [], closed: new Set(), fair });
    expect(acts.some((a) => a.type === "create")).toBe(false);
  });
  it("doesn't open goal windows on a non-flagship match even when it has pre-match markets (rent)", () => {
    const r: ReplayId = { espnId: "1", startUnix: 1_800_000_000, speed: 1 };
    const live = { ...replayAt(source, r, r.startUnix + 600), id: "lal:998", league: "lal", replay: undefined };
    const pre = { address: "m1", marketId: "0", authority: "pda", name: "", parsed: { eventId: "lal:998", kind: "1X2:H", label: "x" }, startTs: 0, endTs: r.startUnix, lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs: 0, totalLpShares: "1", resolved: false, winningSide: 0, initialPriceBps: 4500, price: null, suspended: true } as MarketState;
    fair.set("lal:998", fair.get("X")!);
    const acts = plan({ now: r.startUnix + 600, fixtures: [live], markets: [pre], closed: new Set(), fair });
    expect(acts.some((a) => a.type === "create" && a.kind.startsWith("GW:"))).toBe(false);
  });
  it("does open them on a flagship match", () => {
    const r: ReplayId = { espnId: "1", startUnix: 1_800_000_000, speed: 1 };
    const live = { ...replayAt(source, r, r.startUnix + 600), id: "401", league: "epl", replay: undefined };
    fair.set("401", fair.get("X")!);
    const acts = plan({ now: r.startUnix + 600, fixtures: [live], markets: [], closed: new Set(), fair });
    expect(acts.some((a) => a.type === "create" && a.kind.startsWith("GW:"))).toBe(true);
  });
});
