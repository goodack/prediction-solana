/**
 * The fixture universe the loop and the app work from: every covered league from ESPN
 * (4 days back → 3 days ahead; 7 for football so the next matchweek is always listed) plus
 * replays that exist on-chain (their schedule is encoded in the fixture key) and any fixture our
 * markets reference that fell outside the window.
 */
import type { MarketState } from "../chain/pmamm";
import { fetchEvent, fetchFixtures, fetchUsSource, LEAGUES as FLAGSHIP } from "../feeds/espn";
import { usReplayAt, type UsSource } from "../feeds/usreplay";
import { parseReplayId, replayAt } from "../feeds/replay";
import type { Fixture } from "../feeds/types";
import { parseFixtureId } from "../leagues";

let espnCache: { at: number; fixtures: Fixture[] } | null = null;
const usSourceCache = new Map<string, UsSource>();

/** A finished US game's play-by-play (cached for the life of the instance). */
export async function usReplaySource(league: string, espnId: string): Promise<UsSource | null> {
  const key = `${league}:${espnId}`;
  const hit = usSourceCache.get(key);
  if (hit) return hit;
  const src = await fetchUsSource(espnId, league);
  if (src) usSourceCache.set(key, src);
  return src;
}
const sourceCache = new Map<string, Fixture>();

/** Leagues with open markets need second-by-second scores; the rest refresh every 30 s. */
export async function espnFixtures(maxAgeMs = 2_500, hot: Set<string> = new Set()): Promise<Fixture[]> {
  if (espnCache && Date.now() - espnCache.at < maxAgeMs) return espnCache.fixtures;
  const fixtures = await fetchFixtures({ daysBack: 4, daysAhead: 3, footballDaysAhead: 7, liveTtlMs: maxAgeMs, hot });
  if (fixtures.length || !espnCache) espnCache = { at: Date.now(), fixtures };
  return espnCache.fixtures;
}

export async function replaySource(espnId: string): Promise<Fixture | null> {
  const hit = sourceCache.get(espnId);
  if (hit) return hit;
  for (const lg of FLAGSHIP) {
    const f = await fetchEvent(espnId, lg);
    if (f && f.phase === "FT") {
      sourceCache.set(espnId, f);
      return f;
    }
  }
  return null;
}

const missingWarned = new Map<string, number>();
/** A replay with markets couldn't be rebuilt from ESPN on this instance (once a minute per id). */
function warnMissingReplay(id: string) {
  const last = missingWarned.get(id) ?? 0;
  if (Date.now() - last < 60_000) return;
  missingWarned.set(id, Date.now());
  console.warn(`REPLAY missing ${id}: ESPN source unavailable on this instance`);
}

/** League codes that currently have unresolved markets. */
export function hotLeagues(markets: MarketState[]): Set<string> {
  const hot = new Set<string>();
  for (const m of markets) {
    if (m.resolved || !m.parsed) continue;
    const { code } = parseFixtureId(m.parsed.eventId);
    if (code) hot.add(code);
  }
  return hot;
}

/** ESPN fixtures + live replays + fixtures referenced by markets but outside the window. */
export async function allFixtures(markets: MarketState[], nowUnix: number): Promise<Fixture[]> {
  const base = await espnFixtures(2_500, hotLeagues(markets));
  const ids = new Set(base.map((f) => f.id));
  const out = [...base];
  const referenced = new Set(markets.filter((m) => !m.resolved || m.parsed?.eventId.startsWith("R")).map((m) => m.parsed?.eventId).filter(Boolean) as string[]);
  for (const id of referenced) {
    if (ids.has(id)) continue;
    const r = parseReplayId(id);
    if (r?.league) {
      const src = await usReplaySource(r.league, r.espnId);
      if (src) out.push(usReplayAt(src, r, nowUnix));
      else warnMissingReplay(id);
    } else if (r) {
      const src = await replaySource(r.espnId);
      if (src) out.push(replayAt(src, r, nowUnix));
      else warnMissingReplay(id);
    } else {
      const { code, espnId } = parseFixtureId(id);
      if (!/^\d+$/.test(espnId)) continue;
      for (const lg of code ? [code] : FLAGSHIP.map((l) => l.code)) {
        const f = await fetchEvent(espnId, lg);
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
