import { describe, expect, it } from "vitest";
import type { FixtureView, MarketView, MeView, StateView } from "../state-types";
import { agentFixture, agentPicks, filterFixtures, oddsOf, pickName } from "./views";

const team = (short: string, abbr: string) => ({ id: abbr, name: short, short, abbr, logo: "" });
const mkt = (address: string, kind: string, price: number | null, status: MarketView["status"] = "open"): MarketView => ({
  address,
  kind,
  label: kind,
  price,
  seedPrice: price ?? 0.5,
  status,
  winningSide: 0,
  endTs: 0,
});
const fixture = (id: string, over: Partial<FixtureView> = {}): FixtureView => ({
  id,
  espnId: id,
  league: "epl",
  sport: "soccer",
  leagueName: "Premier League",
  leagueLogo: "",
  kickoff: "2026-12-08T20:00:00.000Z",
  home: team("Chelsea", "CHE"),
  away: team("Liverpool", "LIV"),
  phase: "pre",
  minute: 0,
  clock: "",
  score: { home: 0, away: 0 },
  goals: [],
  markets: [mkt("H", "1X2:H", 0.4), mkt("D", "1X2:D", 0.3), mkt("A", "1X2:A", 0.3), mkt("OU", "OU25", 0.55)],
  ...over,
});

const live = fixture("2", { phase: "2H", minute: 63, clock: "63'", score: { home: 1, away: 1 }, home: team("Arsenal", "ARS"), away: team("Spurs", "TOT"), kickoff: "2026-12-07T19:00:00.000Z" });
const state: StateView = { serverTime: Date.parse("2026-12-07T20:10:00Z") / 1000, fixtures: [fixture("1"), live], pool: null, program: "", authority: "" };

describe("agent views", () => {
  it("prices like the app (fee-adjusted decimal odds)", () => {
    expect(oddsOf(0.4)).toBe(2.45);
    expect(oddsOf(null)).toBeNull();
  });

  it("names picks in fan language", () => {
    expect(pickName(state.fixtures[0], "1X2:H", "yes")).toBe("Chelsea to win");
    expect(pickName(state.fixtures[0], "OU25", "no")).toBe("Under 2.5 goals");
  });

  it("groups a fixture's markets with odds and chance", () => {
    const f = agentFixture(state.fixtures[0], "https://x");
    expect(f.marketsOpen).toBe(true);
    expect(f.markets[0]).toMatchObject({ market: "Match result" });
    expect(f.markets[0].prices[0]).toEqual({ pick: "Chelsea to win", odds: 2.45, chance: 40, state: "open" });
    expect(f.url).toBe("https://x/#m=1");
  });

  it("says when markets open for a match without them", () => {
    expect(agentFixture(fixture("3", { markets: [] }), "https://x")).toMatchObject({ marketsOpen: false, marketsOpenFrom: "2026-12-06T20:00:00.000Z" });
    expect(agentFixture(fixture("4", { markets: [], league: "nba" }), "https://x").marketsOpenFrom).toBe("on request");
  });

  it("filters live and searches", () => {
    expect(filterFixtures(state.fixtures, { when: "live", now: state.serverTime * 1000 }).map((f) => f.id)).toEqual(["2"]);
    const byName = filterFixtures(state.fixtures, { when: "all", now: 0, score: (f) => (f.home.short.startsWith("Ch") ? 1 : 0) });
    expect(byName.map((f) => f.id)).toEqual(["1"]);
  });

  it("summarises picks: open single, acca progress, live match, next kick-off", () => {
    const me: MeView = {
      wallet: "W",
      usdc: 80,
      sol: 0,
      lp: null,
      positions: [{ market: "H", fixtureId: "1", kind: "1X2:H", label: "", side: "yes", shares: 10, price: 0.4, status: "open", won: null }],
      accas: [
        {
          address: "acc",
          nonce: "1",
          stake: 5,
          odds: 6.2,
          payout: 31,
          status: "open",
          placedTs: 0,
          settledTs: 0,
          legs: [
            { market: "x", side: 1, fixtureId: "2", kind: "1X2:H", result: "pending" },
            { market: "y", side: 1, fixtureId: "1", kind: "1X2:A", result: "won" },
          ],
        },
      ],
    };
    const p = agentPicks(me, state, "https://x");
    expect(p.open).toHaveLength(2);
    expect(p.open[0]).toMatchObject({ type: "acca", name: "2-leg acca", progress: "1 of 2 legs won, 1 to play" });
    expect(p.open[1]).toMatchObject({ type: "single", pick: "Chelsea to win", pays: 10, worthNow: 4, chance: 40 });
    expect(p.summary).toContain("2 open picks paying up to 41.00 mUSDC");
    expect(p.summary).toContain("Live now: Arsenal 1-1 Spurs (63')");
    expect(p.nextEvents[0]).toEqual({ at: "2026-12-08T20:00:00.000Z", what: "Chelsea v Liverpool kicks off" });
  });

  it("says so when there's nothing open", () => {
    const p = agentPicks({ wallet: "W", usdc: 12.5, sol: 0, lp: null, positions: [], accas: [] }, state, "https://x");
    expect(p.summary).toBe("No open picks. 12.50 mUSDC in the wallet.");
  });
});
