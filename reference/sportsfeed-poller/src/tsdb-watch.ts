// Latency comparator: poll TheSportsDB free-key (123) livescore every 20s and log
// first-seen score changes for given TSDB event ids. Compare against ESPN JSONL logs.
//   node --network-family-autoselection-attempt-timeout=3000 src/tsdb-watch.ts evidence/live/tsdb.jsonl 2579989 2580323 2598422
import { appendFileSync } from "node:fs";

const [out, ...ids] = process.argv.slice(2);
const last = new Map<string, string>();
const URL = "https://www.thesportsdb.com/api/v1/json/123/livescore.php?s=Soccer";

for (;;) {
  try {
    const d: any = await (await fetch(URL)).json();
    for (const e of d.livescore ?? []) {
      if (ids.length && !ids.includes(e.idEvent)) continue;
      const key = `${e.intHomeScore}-${e.intAwayScore} ${e.strStatus}`;
      if (last.get(e.idEvent) !== key) {
        const rec = { at: new Date().toISOString(), tsdbUpdated: e.updated, id: e.idEvent,
          match: `${e.strHomeTeam} v ${e.strAwayTeam}`, score: key, progress: e.strProgress, prev: last.get(e.idEvent) ?? null };
        console.log(JSON.stringify(rec));
        appendFileSync(out, JSON.stringify(rec) + "\n");
        last.set(e.idEvent, key);
      }
    }
  } catch (err) { console.error(String(err)); }
  await new Promise((r) => setTimeout(r, 20000));
}
