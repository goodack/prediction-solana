// Reference-price sources. Every source returns RAW implied probabilities per outcome
// (exchange mid, or 1/decimal for bookmakers) in fixture outcome order. De-vigging happens in fair.ts.
//
// Keyless today (verified 2 Dec 2026 from an Andorra IP): Polymarket Gamma, Kalshi REST, Smarkets, Pinnacle guest.
// Needs a key: The Odds API (ODDS_API_KEY env), only called when set.

import net from 'node:net';
import dns from 'node:dns';
import type { Fixture } from './fixtures.ts';
import { americanToDecimal, type DevigMethod } from './devig.ts';

// Node's happy-eyeballs gives each address 250ms; on networks with broken IPv6 that makes fetch() to
// CloudFront/Cloudflare hosts (Gamma, Smarkets) fail with ETIMEDOUT while curl works. Prefer IPv4, no race.
net.setDefaultAutoSelectFamily(false);
dns.setDefaultResultOrder('ipv4first');

export type Quote = {
  source: string;
  kind: 'exchange' | 'bookmaker';
  devig: DevigMethod;
  raw: number[]; // implied probability per outcome, fixture order
  bidAsk?: [number, number][]; // per outcome, exchanges only
  meta?: Record<string, unknown>;
  fetchedMs: number;
};

const UA = { 'User-Agent': 'odds-spike/0.1', accept: 'application/json' };

async function getJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  const res = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${res.status} ${url} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

function idxFor(fx: Fixture, label: string): number {
  const l = label.toLowerCase();
  return fx.outcomes.findIndex((o) => o.names.some((n) => l.includes(n.toLowerCase())));
}

function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const t0 = performance.now();
  return fn().then((v) => [v, Math.round(performance.now() - t0)]);
}

/** Polymarket Gamma: one call returns bestBid/bestAsk for every moneyline leg (same book Jupiter routes to). */
export async function polymarket(fx: Fixture): Promise<Quote> {
  const [ev, ms] = await timed(() => getJson(`https://gamma-api.polymarket.com/events?slug=${fx.polymarketSlug}`));
  const e = ev[0];
  const raw = new Array(fx.outcomes.length).fill(NaN);
  const ba: [number, number][] = new Array(fx.outcomes.length);
  for (const m of e.markets) {
    if (m.sportsMarketType !== 'moneyline' || m.closed) continue;
    const outcomes: string[] = JSON.parse(m.outcomes);
    if (outcomes[0] === 'Yes') {
      // soccer: one binary market per leg ("Will Chelsea FC win…", "…end in a draw?")
      const i = /draw/i.test(m.question) ? idxFor(fx, 'draw') : idxFor(fx, m.question);
      if (i < 0) continue;
      raw[i] = (m.bestBid + m.bestAsk) / 2;
      ba[i] = [m.bestBid, m.bestAsk];
    } else {
      // NFL: single market, outcomes [teamA, teamB]; bestBid/bestAsk quote outcomes[0]
      const i0 = idxFor(fx, outcomes[0]), i1 = idxFor(fx, outcomes[1]);
      const mid = (m.bestBid + m.bestAsk) / 2;
      raw[i0] = mid; raw[i1] = 1 - mid;
      ba[i0] = [m.bestBid, m.bestAsk]; ba[i1] = [1 - m.bestAsk, 1 - m.bestBid];
    }
  }
  return { source: 'polymarket', kind: 'exchange', devig: 'multiplicative', raw, bidAsk: ba, meta: { eventLiquidityUsd: e.liquidity, volumeUsd: e.volume }, fetchedMs: ms };
}

/** Kalshi public REST (no auth for reads). One binary market per leg; *_dollars fields are strings. */
export async function kalshi(fx: Fixture): Promise<Quote> {
  const [d, ms] = await timed(() => getJson(`https://api.elections.kalshi.com/trade-api/v2/events/${fx.kalshiEventTicker}?with_nested_markets=true`));
  const markets = d.event?.markets ?? d.markets;
  const raw = new Array(fx.outcomes.length).fill(NaN);
  const ba: [number, number][] = new Array(fx.outcomes.length);
  let vol = 0;
  for (const m of markets) {
    const i = idxFor(fx, m.yes_sub_title);
    if (i < 0) continue;
    const bid = Number(m.yes_bid_dollars), ask = Number(m.yes_ask_dollars);
    raw[i] = (bid + ask) / 2; ba[i] = [bid, ask];
    vol += Number(m.volume_fp ?? 0);
  }
  return { source: 'kalshi', kind: 'exchange', devig: 'multiplicative', raw, bidAsk: ba, meta: { contractsTraded: vol }, fetchedMs: ms };
}

/** Smarkets (UK exchange) public v3 API. Prices are basis points of probability. */
export async function smarkets(fx: Fixture): Promise<Quote> {
  const S = 'https://api.smarkets.com/v3';
  const t0 = performance.now();
  const ko = new Date(fx.kickoff).getTime();
  const w = (fx.smarkets?.windowMins ?? 30) * 60_000;
  const q = new URLSearchParams({
    type: fx.smarkets!.type, state: 'upcoming', limit: '100',
    start_datetime_min: new Date(ko - w).toISOString().replace('.000', ''),
    start_datetime_max: new Date(ko + w).toISOString().replace('.000', ''),
  });
  let events = (await getJson(`${S}/events/?${q}`)).events;
  if (!events.length) events = (await getJson(`${S}/events/?${q.toString().replace('state=upcoming', 'state=live')}`)).events;
  const home = fx.outcomes[0].names[0], away = fx.outcomes[fx.outcomes.length - 1].names[0];
  const ev = events.find((e: any) => e.name.includes(home) && e.name.includes(away));
  if (!ev) throw new Error(`smarkets: no event for ${fx.title}`);
  const { markets } = await getJson(`${S}/events/${ev.id}/markets/`);
  const mkt = markets.find((m: any) => ['Full-time result', 'Winner', 'Money line'].includes(m.name));
  const [{ contracts }, quotes] = await Promise.all([
    getJson(`${S}/markets/${mkt.id}/contracts/`),
    getJson(`${S}/markets/${mkt.id}/quotes/`),
  ]);
  const raw = new Array(fx.outcomes.length).fill(NaN);
  const ba: [number, number][] = new Array(fx.outcomes.length);
  for (const c of contracts) {
    const i = idxFor(fx, c.name);
    const qq = quotes[c.id];
    if (i < 0 || !qq) continue;
    const bid = Math.max(...qq.bids.map((b: any) => b.price)) / 10_000;
    const ask = Math.min(...qq.offers.map((o: any) => o.price)) / 10_000;
    raw[i] = (bid + ask) / 2; ba[i] = [bid, ask];
  }
  return { source: 'smarkets', kind: 'exchange', devig: 'multiplicative', raw, bidAsk: ba, meta: { eventId: ev.id, marketId: mkt.id }, fetchedMs: Math.round(performance.now() - t0) };
}

/**
 * Pinnacle via the UNOFFICIAL guest API that powers pinnacle.com. Sharpest 1X2 line, but no ToS
 * permission for programmatic use: treat as a dev-time cross-check, not a production dependency.
 */
export async function pinnacle(fx: Fixture): Promise<Quote> {
  const P = 'https://guest.api.arcadia.pinnacle.com/0.1';
  const t0 = performance.now();
  const lg = fx.pinnacle!.leagueId;
  const [matchups, markets] = await Promise.all([
    getJson(`${P}/leagues/${lg}/matchups`),
    getJson(`${P}/leagues/${lg}/markets/straight`),
  ]);
  const home = fx.outcomes[0].names[0], away = fx.outcomes[fx.outcomes.length - 1].names[0];
  const mu = matchups.find((m: any) => m.type === 'matchup' && !m.parentId &&
    m.participants?.some((p: any) => p.name.includes(home)) && m.participants?.some((p: any) => p.name.includes(away)));
  if (!mu) throw new Error(`pinnacle: no matchup for ${fx.title}`);
  const ml = markets.find((x: any) => x.matchupId === mu.id && x.type === 'moneyline' && x.period === 0);
  const raw = new Array(fx.outcomes.length).fill(NaN);
  const desigToKey: Record<string, string> = {};
  for (const p of mu.participants) desigToKey[p.alignment] = fx.outcomes[idxFor(fx, p.name)]?.key;
  desigToKey.draw = 'draw';
  for (const pr of ml.prices) {
    const key = desigToKey[pr.designation];
    const i = fx.outcomes.findIndex((o) => o.key === key);
    if (i >= 0) raw[i] = 1 / americanToDecimal(pr.price);
  }
  return { source: 'pinnacle', kind: 'bookmaker', devig: 'shin', raw, meta: { matchupId: mu.id, american: ml.prices }, fetchedMs: Math.round(performance.now() - t0) };
}

/**
 * The Odds API v4 (needs ODDS_API_KEY; free tier = 500 credits/month, cost = markets x regions).
 * Pulls Betfair Exchange (back side of h2h) + Pinnacle in one call by naming bookmakers explicitly.
 * Returns one Quote per bookmaker found. UNTESTED end-to-end: no key was available during the spike.
 */
export async function oddsApi(fx: Fixture): Promise<Quote[]> {
  const key = process.env.ODDS_API_KEY;
  if (!key || !fx.oddsApi) return [];
  const t0 = performance.now();
  const url = `https://api.the-odds-api.com/v4/sports/${fx.oddsApi.sportKey}/odds?apiKey=${key}` +
    `&bookmakers=betfair_ex_uk,pinnacle,smarkets,matchbook&markets=h2h&oddsFormat=decimal`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`odds-api ${res.status} ${await res.text()}`);
  const remaining = res.headers.get('x-requests-remaining');
  const games: any[] = await res.json();
  const home = fx.outcomes[0].names[0], away = fx.outcomes[fx.outcomes.length - 1].names[0];
  const g = games.find((x) => x.home_team.includes(home) && x.away_team.includes(away));
  if (!g) return [];
  const out: Quote[] = [];
  for (const bk of g.bookmakers) {
    const h2h = bk.markets.find((m: any) => m.key === 'h2h');
    if (!h2h) continue;
    const raw = new Array(fx.outcomes.length).fill(NaN);
    for (const o of h2h.outcomes) { const i = idxFor(fx, o.name); if (i >= 0) raw[i] = 1 / o.price; }
    const isEx = bk.key.includes('_ex') || ['smarkets', 'matchbook'].includes(bk.key);
    out.push({ source: `oddsapi:${bk.key}`, kind: isEx ? 'exchange' : 'bookmaker', devig: isEx ? 'multiplicative' : 'shin', raw, meta: { lastUpdate: bk.last_update, creditsRemaining: remaining }, fetchedMs: Math.round(performance.now() - t0) });
  }
  return out;
}
