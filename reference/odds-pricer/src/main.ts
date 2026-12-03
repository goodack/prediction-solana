// Usage: node src/main.ts [fixtureId]   (default che-liv)
// Env: ODDS_API_KEY=... adds Betfair Exchange/Pinnacle via The Odds API; NO_PINNACLE=1 drops the unofficial source.

import { writeFileSync, mkdirSync } from 'node:fs';
import { FIXTURES } from './fixtures.ts';
import { fairPrice } from './fair.ts';

const id = process.argv[2] ?? 'che-liv';
const fx = FIXTURES[id];
if (!fx) throw new Error(`unknown fixture ${id}; have ${Object.keys(FIXTURES).join(', ')}`);

const fp = await fairPrice(fx);
const pct = (x: number) => (x * 100).toFixed(1).padStart(5);
console.log(`\n${fp.title}  kickoff ${fp.kickoff}`);
console.log(`source       kind       ovr%   ${fp.outcomes.map((o) => o.padStart(10)).join('')}   (raw -> de-vigged %)   ms`);
for (const s of fp.sources) {
  console.log(
    `${s.source.padEnd(12)} ${s.kind.padEnd(10)} ${String(s.overroundPct).padStart(5)}  ` +
    s.raw.map((r, i) => `${pct(r)}>${pct(s.fair[i])}`.padStart(10)).join('') +
    `   ${s.devig.padEnd(14)} ${s.fetchedMs}`,
  );
}
console.log(`BLEND                          ${Object.values(fp.fair).map((x) => pct(x).padStart(10)).join('')}`);
console.log(`dispersion ${fp.dispersionPp}pp   failures: ${JSON.stringify(fp.failures)}`);
console.log('pm-AMM seeds:', JSON.stringify(fp.pmAmm, null, 0));

mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
const file = new URL(`../out/fair-${id}.json`, import.meta.url);
writeFileSync(file, JSON.stringify(fp, null, 2));
console.log(`wrote ${file.pathname}`);
