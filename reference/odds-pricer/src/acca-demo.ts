// Live 3-leg acca: Liverpool (at Chelsea) + Arsenal (at Spurs) + Bills (at Patriots), priced off blended fair probs.
// Usage: node src/acca-demo.ts [marginPct=5] [stake=10]

import { writeFileSync } from 'node:fs';
import { FIXTURES } from './fixtures.ts';
import { fairPrice } from './fair.ts';
import { priceAcca, type AccaLeg } from './acca.ts';

const margin = Number(process.argv[2] ?? 5);
const stake = Number(process.argv[3] ?? 10);
const picks: [string, 'home' | 'draw' | 'away'][] = [['che-liv', 'away'], ['tot-ars', 'away'], ['ne-buf', 'away']];

const legs: AccaLeg[] = [];
for (const [fid, key] of picks) {
  const fp = await fairPrice(FIXTURES[fid]);
  const label = FIXTURES[fid].outcomes.find((o) => o.key === key)!.label;
  legs.push({ fixtureId: fid, selection: `${label} (${fp.title})`, fairProb: fp.fair[key] });
  console.log(`${fp.title.padEnd(28)} ${label.padEnd(10)} fair ${(fp.fair[key] * 100).toFixed(1)}%  from [${fp.sources.map((s) => s.source).join(', ')}]  dispersion ${fp.dispersionPp}pp`);
}
const a = priceAcca(legs, { marginPct: margin, stake, maxPayout: 500 });
const b = priceAcca(legs, { marginPct: margin, stake, maxPayout: 500, model: 'perLeg' });
console.log(`\nfair acca ${a.fairDecimal} (p=${(a.fairProb * 100).toFixed(2)}%)`);
console.log(`margin ${margin}% on acca:    offer ${a.offeredDecimal}  stake ${stake} -> payout ${a.payout}, house edge ${a.houseEdgePct}%`);
console.log(`margin ${margin}% per leg:    offer ${b.offeredDecimal}  stake ${stake} -> payout ${b.payout}, house edge ${b.houseEdgePct}%`);
writeFileSync(new URL('../out/acca-demo.json', import.meta.url), JSON.stringify({ accaMargin: a, perLegMargin: b }, null, 2));
