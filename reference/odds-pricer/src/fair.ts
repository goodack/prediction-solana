// Multi-source fair price: fetch -> de-vig each source -> weighted blend -> pm-AMM seed bps.

import type { Fixture } from './fixtures.ts';
import { devig, overround, toBps } from './devig.ts';
import * as src from './sources.ts';
import type { Quote } from './sources.ts';

// Blend weights. Sharp bookmaker and deepest exchanges weigh most. Tune once we see live dispersion.
export const WEIGHTS: Record<string, number> = {
  pinnacle: 1.0,
  'oddsapi:pinnacle': 1.0,
  'oddsapi:betfair_ex_uk': 1.0,
  polymarket: 1.0,
  kalshi: 0.6,
  smarkets: 0.6,
  'oddsapi:smarkets': 0.6,
  'oddsapi:matchbook': 0.6,
};

export type SourceResult = Quote & { overroundPct: number; fair: number[]; weight: number };

export type FairPrice = {
  fixture: string;
  title: string;
  kickoff: string;
  generatedAt: string;
  outcomes: string[];
  fair: Record<string, number>; // blended, sums to 1
  fairDecimalOdds: Record<string, number>;
  dispersionPp: number; // max |source - blend| across outcomes, percentage points
  sources: SourceResult[];
  failures: { source: string; error: string }[];
  pmAmm: {
    // Option A (recommended): N independent binary pm-AMM markets, each seeded at its fair price.
    binaryMarkets: { outcome: string; name: string; initialPriceBps: number }[];
    // Option B: GroupMarket. The program forces every leg to seed at 10_000/N bps, so it cannot open at fair;
    // the reprice bot must trade each leg to `targetBps` straight after creation.
    groupMarket: { legCount: number; forcedSeedBps: number; targetBps: number[] };
  };
};

export async function collect(fx: Fixture): Promise<{ quotes: Quote[]; failures: { source: string; error: string }[] }> {
  const jobs: [string, () => Promise<Quote | Quote[]>][] = [];
  if (fx.polymarketSlug) jobs.push(['polymarket', () => src.polymarket(fx)]);
  if (fx.kalshiEventTicker) jobs.push(['kalshi', () => src.kalshi(fx)]);
  if (fx.smarkets) jobs.push(['smarkets', () => src.smarkets(fx)]);
  if (fx.pinnacle && process.env.NO_PINNACLE !== '1') jobs.push(['pinnacle', () => src.pinnacle(fx)]);
  if (fx.oddsApi && process.env.ODDS_API_KEY) jobs.push(['oddsapi', () => src.oddsApi(fx)]);
  const settled = await Promise.allSettled(jobs.map(([, f]) => f()));
  const quotes: Quote[] = [];
  const failures: { source: string; error: string }[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') quotes.push(...([] as Quote[]).concat(r.value));
    else failures.push({ source: jobs[i][0], error: String(r.reason?.message ?? r.reason) });
  });
  return { quotes: quotes.filter((q) => q.raw.every((x) => Number.isFinite(x) && x > 0)), failures };
}

export function blend(fx: Fixture, quotes: Quote[], failures: { source: string; error: string }[] = []): FairPrice {
  if (!quotes.length) throw new Error(`no usable sources for ${fx.title}: ${JSON.stringify(failures)}`);
  const sources: SourceResult[] = quotes.map((q) => ({
    ...q,
    overroundPct: +(overround(q.raw) * 100).toFixed(2),
    fair: devig(q.raw, q.devig),
    weight: WEIGHTS[q.source] ?? 0.5,
  }));
  const W = sources.reduce((a, s) => a + s.weight, 0);
  const n = fx.outcomes.length;
  const p = Array.from({ length: n }, (_, i) => sources.reduce((a, s) => a + s.weight * s.fair[i], 0) / W);
  const dispersionPp = Math.max(...sources.flatMap((s) => s.fair.map((x, i) => Math.abs(x - p[i]) * 100)));
  const bps = toBps(p);
  const keyed = <T,>(xs: T[]) => Object.fromEntries(fx.outcomes.map((o, i) => [o.key, xs[i]]));
  return {
    fixture: fx.id,
    title: fx.title,
    kickoff: fx.kickoff,
    generatedAt: new Date().toISOString(),
    outcomes: fx.outcomes.map((o) => o.label),
    fair: keyed(p.map((x) => +x.toFixed(4))),
    fairDecimalOdds: keyed(p.map((x) => +(1 / x).toFixed(3))),
    dispersionPp: +dispersionPp.toFixed(2),
    sources,
    failures,
    pmAmm: {
      binaryMarkets: fx.outcomes.map((o, i) => ({
        outcome: o.key,
        name: o.key === 'draw' ? `${fx.title}: draw?` : `${fx.title}: ${o.label} to win?`,
        initialPriceBps: bps[i],
      })),
      groupMarket: { legCount: n, forcedSeedBps: Math.floor(10_000 / n), targetBps: bps },
    },
  };
}

export async function fairPrice(fx: Fixture): Promise<FairPrice> {
  const { quotes, failures } = await collect(fx);
  return blend(fx, quotes, failures);
}
