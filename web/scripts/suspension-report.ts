/**
 * Suspension on vs off: pool P&L over real recent EPL goals (ESPN), written to
 * docs/evidence/suspension-pnl.md.   npx tsx scripts/suspension-report.ts [--days 5]
 */
import fs from "fs";
import path from "path";
import { fetchFixtures } from "../src/lib/feeds/espn";
import { lambdaFromOver25 } from "../src/lib/feeds/fair";
import { leagueByCode } from "../src/lib/leagues";
import { goalWindow, suspensionPnl } from "../src/lib/pricing/sniping";

const days = Number(process.argv[process.argv.indexOf("--days") + 1] || 5);
(async () => {
  const fx = await fetchFixtures({ leagues: [leagueByCode("epl")!, leagueByCode("ucl")!], daysBack: days, daysAhead: 0 });
  const done = fx.filter((f) => f.phase === "FT" && !f.replay);
  const lambda = lambdaFromOver25(0.55); // league-typical expected goals (≈2.7)
  const ms = done.map((f) => ({ id: f.id, label: `${f.home.short} ${f.score.home}–${f.score.away} ${f.away.short} (${f.kickoff.slice(0, 10)})`, lambda, goals: f.goals.map((g) => g.minute) }));
  const { rows, total } = suspensionPnl(ms);
  const u = (n: number) => (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(0);
  const g20 = goalWindow(0.2, 100);
  const md = [
    `# Goal suspension: on vs off (pool P&L over real goals)`,
    ``,
    `Generated ${new Date().toISOString()} by \`scripts/suspension-report.ts\` over **${done.length} finished EPL/UCL matches** from the last ${days} days (ESPN), **${total.goals} goals** in **${total.windowsWithGoal} goal windows**.`,
    ``,
    `**Model.** Each 10-minute in-play window is a pm-AMM market seeded with 100 mUSDC at its fair price (Poisson, λ ≈ ${lambda.toFixed(2)} goals/match). As the market's only liquidity, the pool holds more YES ("goal") than NO, so when a goal lands it *gains*, unless someone who already knows buys YES first. An informed trader buys until the price is 0.97 (pm-AMM curve, 2% fee). Example, a window priced at 20%: left alone the pool ends **${u(g20.untouched)}**; sniped it ends **${u(g20.sniped)}**; the sniper takes **${g20.sniperProfit.toFixed(0)}**.`,
    ``,
    `| Pool result in the windows decided by a goal | Suspension **off** (window stays open after the goal) | Suspension **on** (Accana) |`,
    `|---|---|---|`,
    `| Who can trade a decided window | Anyone who saw the goal: TV, any score app, **our own live score** | Only someone ahead of our feed (ESPN lags the event by 40–100 s, measured), trading the AMM directly in that gap |`,
    `| Bettors at feed speed (incl. our app's users) | **${u(total.poolOff)} mUSDC** | **${u(total.poolOn)} mUSDC** |`,
    `| One trader faster than our feed | ${u(total.poolOff)} | ${u(total.poolOnFaster)} (the remaining gap) |`,
    `| **All ${done.length * 10} windows** (adding the ${done.length * 10 - total.windowsWithGoal} without a goal: ${u(total.poolNoGoal)} either way) | **${u(total.poolOff + total.poolNoGoal)}** | **${u(total.poolOn + total.poolNoGoal)}** |`,
    ``,
    `**Read:** with suspension off, every goal hands its window to everyone watching, including our own users, and the pool ends ${u(total.poolOff)} on those windows. With suspension on it keeps ${u(total.poolOn)}, and across all windows the in-play book ends ${u(total.poolOn + total.poolNoGoal)} instead of ${u(total.poolOff + total.poolNoGoal)}: a swing of **${(total.poolOn - total.poolOff).toFixed(0)} mUSDC** over ${total.goals} goals (fair prices make an untouched book roughly break even; any edge comes from the margin, not modelled here). The one remaining risk is a trader faster than our feed (stadium/TV vs ESPN): they take the window's windfall, and the pool can't lose more than the window's 100 mUSDC seed against what it put in; production closes it with an official low-latency feed and/or a Polymarket price-jump trigger. Relay bets also wait 5 s and are re-checked against the score.`,
    ``,
    `| Match | Goals | Goal windows | Pool, suspension off | Pool, suspension on | On, faster trader |`,
    `|---|---|---|---|---|---|`,
    ...rows.map((r) => `| ${r.match} | ${r.goals} | ${r.windowsWithGoal} | ${u(r.poolOff)} | ${u(r.poolOn)} | ${u(r.poolOnFaster)} |`),
    ``,
  ].join("\n");
  const out = path.join(__dirname, "../../docs/evidence/suspension-pnl.md");
  fs.writeFileSync(out, md);
  console.log(`${done.length} matches, ${total.goals} goals: pool off ${u(total.poolOff)} | on ${u(total.poolOn)} | on vs faster trader ${u(total.poolOnFaster)} → ${out}`);
  process.exit(0);
})();
