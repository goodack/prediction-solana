/**
 * The fixture universe the loop and the app work from: EPL + UCL from ESPN (yesterday → +3 days)
 * plus any replays that exist on-chain (their schedule is encoded in the fixture key).
 */
import type { MarketState } from "../chain/pmamm";
import { fetchEvent, fetchFixtures, LEAGUES } from "../feeds/espn";
import { parseReplayId, replayAt } from "../feeds/replay";
import type { Fixture } from "../feeds/types";

let espnCache: { at: number; fixtures: Fixture[] } | null = null;
const sourceCache = new Map<string, Fixture>();

export async function espnFixtures(maxAgeMs = 2_500): Promise<Fixture[]> {
  if (espnCache && Date.now() - espnCache.at < maxAgeMs) return espnCache.fixtures;
  const fixtures = await fetchFixtures(1, 3, maxAgeMs);
  if (fixtures.length || !espnCache) espnCache = { at: Date.now(), fixtures };
  return espnCache.fixtures;
}

export async function replaySource(espnId: string): Promise<Fixture | null> {
  const hit = sourceCache.get(espnId);
  if (hit) return hit;
  for (const lg of LEAGUES) {
    const f = await fetchEvent(espnId, lg);
    if (f && f.phase === "FT") {
      sourceCache.set(espnId, f);
      return f;
    }
  }
  return null;
}

/** ESPN fixtures + live replays + any ESPN fixtures referenced by markets but outside the range. */
export async function allFixtures(markets: MarketState[], nowUnix: number): Promise<Fixture[]> {
  const base = await espnFixtures();
  const ids = new Set(base.map((f) => f.id));
  const out = [...base];
  const referenced = new Set(markets.filter((m) => !m.resolved || m.parsed?.eventId.startsWith("R")).map((m) => m.parsed?.eventId).filter(Boolean) as string[]);
  for (const id of referenced) {
    if (ids.has(id)) continue;
    const r = parseReplayId(id);
    if (r) {
      const src = await replaySource(r.espnId);
      if (src) out.push(replayAt(src, r, nowUnix));
    } else if (/^\d+$/.test(id)) {
      for (const lg of LEAGUES) {
        const f = await fetchEvent(id, lg);
        if (f) {
          out.push(f);
          break;
        }
      }
    }
    ids.add(id);
  }
  return out;
}
