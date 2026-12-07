/** Dry-run a US replay through the planner on a fake chain: npx tsx scripts/sim-us-replay.ts nfl 401873100 */
import type { MarketState } from "../src/lib/chain/pmamm";
import { fetchUsSource } from "../src/lib/feeds/espn";
import { usReplayAt, usReplayDurationSecs } from "../src/lib/feeds/usreplay";
import { plan, type Action } from "../src/lib/live/plan";
import { modelHomeWin } from "../src/lib/live/inplay";

const [league = "nfl", espnId = "401873100", speedArg = "4"] = process.argv.slice(2);
(async () => {
  const src = await fetchUsSource(espnId, league);
  if (!src) throw new Error("no source");
  const speed = Number(speedArg);
  const r = { espnId, startUnix: 2_000_000_000, speed, league };
  const dur = usReplayDurationSecs(src, speed);
  console.log(`${src.fixture.away.short} @ ${src.fixture.home.short} final ${src.fixture.score.home}-${src.fixture.score.away}, ${src.points.length} plays, pre ${src.preHome.toFixed(3)}, line ${src.totalLine}, ${Math.round(dur / 60)} min at ${speed}x`);
  const markets: MarketState[] = [];
  const closed = new Set<string>();
  let n = 0;
  const counts: Record<string, number> = {};
  for (let now = r.startUnix - 200; now < r.startUnix + dur + 1500; now += 3) {
    const f = usReplayAt(src, r, now);
    const fair = new Map([[f.id, { home: src.preHome, draw: 0, away: 1 - src.preHome, over25: 0.5, source: "model" as const }]]);
    const live = new Map([[f.id, { home: f.winProb ?? modelHomeWin(f, src.preHome), source: "espn" as const }]]);
    const actions: Action[] = plan({ now, fixtures: [f], markets, closed, fair, liveFair: live, speed: () => speed });
    for (const a of actions) {
      counts[a.type] = (counts[a.type] ?? 0) + 1;
      const t = `${Math.round((now - r.startUnix) / 60)}m ${f.detail} ${f.score.home}-${f.score.away}`;
      if (a.type === "create") {
        markets.push({ address: `m${n++}`, marketId: "0", authority: "pda", name: "", parsed: { eventId: a.fixtureId, kind: a.kind, label: a.label }, startTs: now, endTs: a.endTs, lZero: 1, reserveYes: 0, reserveNo: 0, lastAccrualTs: now, totalLpShares: "1", resolved: false, winningSide: 0, initialPriceBps: a.priceBps, price: a.priceBps / 1e4, suspended: false });
        console.log(t, "OPEN", a.kind, a.label, (a.priceBps / 100).toFixed(1) + "%", "life", a.endTs - now);
      } else {
        const m = markets.find((x) => x.address === a.market);
        if (!m) continue;
        if (a.type === "suspend") { Object.assign(m, { suspended: true, lastAccrualTs: now, price: null }); console.log(t, "SUSPEND", m.parsed!.kind, a.reason); }
        if (a.type === "reprice") Object.assign(m, { price: a.target, lastAccrualTs: now });
        if (a.type === "resolve") { Object.assign(m, { resolved: true, winningSide: a.side === "yes" ? 1 : 2 }); console.log(t, "RESOLVE", m.parsed!.kind, a.side); }
        if (a.type === "winddown") closed.add(m.address);
      }
    }
  }
  console.log(counts, "markets", markets.length, "unresolved", markets.filter((m) => !m.resolved).length);
  process.exit(0);
})();
