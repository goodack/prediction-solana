// Offline checks for de-vig + bps + acca maths. Usage: node src/selftest.ts
import assert from 'node:assert/strict';
import { americanToDecimal, devig, toBps, overround } from './devig.ts';
import { priceAcca } from './acca.ts';

// Pinnacle Chelsea v Liverpool, 2 Dec 2026: +210 / +279 / +117
const q = [210, 279, 117].map((a) => 1 / americanToDecimal(a));
assert.ok(Math.abs(overround(q) - 0.0473) < 0.001);
for (const m of ['multiplicative', 'power', 'shin'] as const) {
  const p = devig(q, m);
  assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-9, m);
  console.log(m.padEnd(15), p.map((x) => (x * 100).toFixed(2)).join(' / '));
}
// Shin/power take more margin off the longshot than multiplicative
assert.ok(devig(q, 'shin')[0] < devig(q, 'multiplicative')[0]);

const bps = toBps([0.3051, 0.2449, 0.45]);
assert.equal(bps.reduce((a, b) => a + b, 0), 10_000);
assert.deepEqual(toBps([0.995, 0.005]), [9900, 100]);

const a = priceAcca(
  [{ fixtureId: 'a', selection: 'A', fairProb: 0.5 }, { fixtureId: 'b', selection: 'B', fairProb: 0.5 }, { fixtureId: 'c', selection: 'C', fairProb: 0.5 }],
  { marginPct: 5, stake: 10 },
);
assert.equal(a.fairDecimal, 8);
assert.equal(a.offeredDecimal, 7.61); // 8 / 1.05 = 7.619 -> floored
assert.ok(a.houseEdgePct > 4.5 && a.houseEdgePct < 5);
assert.throws(() => priceAcca([{ fixtureId: 'a', selection: 'A', fairProb: 0.5 }, { fixtureId: 'a', selection: 'B', fairProb: 0.5 }], { marginPct: 5 }));
console.log('selftest ok', a);
