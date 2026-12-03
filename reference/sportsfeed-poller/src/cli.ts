// Usage (Node >= 23.6 runs .ts directly; no deps):
//   node src/cli.ts fixtures soccer eng.1 20261205
//   node src/cli.ts fixtures nfl nfl 20261206
//   node src/cli.ts replay  soccer eng.1 401879230        # finished fixture -> normalised events
//   node src/cli.ts replay  nfl    nfl   401873081
//   node src/cli.ts live    soccer all   401912738 [out.jsonl]   # live poller, prints + logs JSONL
import { appendFileSync } from "node:fs";
import { fetchScoreboard, fetchSummary, normalise } from "./espn.ts";
import { startMatchStream } from "./stream.ts";
import type { MatchEvent, Sport } from "./types.ts";

const [cmd, sportArg, league, arg] = process.argv.slice(2);
const sport: Sport = sportArg === "nfl" ? "nfl" : "soccer";

const fmt = (e: MatchEvent) =>
  [
    e.type.padEnd(12),
    (e.minute ?? "").padEnd(10),
    (e.team ?? "").padEnd(5),
    `${e.score.home}-${e.score.away}`.padEnd(6),
    (e.detail ?? "").slice(0, 26).padEnd(27),
    (e.player ?? e.text ?? "").slice(0, 50),
    e.lagMs != null ? ` lag=${(e.lagMs / 1000).toFixed(1)}s` : "",
  ].join(" ");

if (cmd === "fixtures") {
  const sb = await fetchScoreboard(sport, league, arg);
  for (const e of sb.events ?? []) {
    const c = e.competitions[0];
    const h = c.competitors.find((x: any) => x.homeAway === "home");
    const a = c.competitors.find((x: any) => x.homeAway === "away");
    console.log(JSON.stringify({
      matchId: `espn:${e.id}`, sport, league, kickoff: e.date,
      home: h.team.displayName, away: a.team.displayName, status: e.status.type.name,
    }));
  }
} else if (cmd === "replay") {
  const s = await fetchSummary(sport, league, arg);
  const { meta, events } = normalise(s, sport);
  console.log(JSON.stringify(meta));
  for (const e of events.filter((e) => e.type !== "sub")) console.log(fmt(e));
  console.log(`\n${events.length} events; sample normalised JSON:`);
  console.log(JSON.stringify(events.find((e) => e.type === "goal" || e.type === "td"), null, 2));
} else if (cmd === "live") {
  const out = process.argv[6];
  console.log(`live: ${sport}/${league}/${arg} (summary 3s, scoreboard 2s)`);
  startMatchStream({
    sport, league, eventId: arg,
    onEvent: (e) => {
      console.log(new Date().toISOString().slice(11, 19), fmt(e));
      if (out) appendFileSync(out, JSON.stringify(e) + "\n");
    },
    onError: (err) => console.error("poll error", String(err)),
    onObserve: (ob) => {
      console.log(ob.at.slice(11, 19), "  observe", ob.via, ob.kind, ob.value);
      if (out) appendFileSync(out, JSON.stringify({ observe: ob }) + "\n");
    },
  });
} else {
  console.log("usage: node src/cli.ts fixtures|replay|live <soccer|nfl> <league> <date|eventId> [out.jsonl]");
}
