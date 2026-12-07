import type { FixtureView } from "../state-types";

/** How long a running replay may be missing from /api/state before the app lets it go. */
export const REPLAY_GRACE_MS = 20_000;

/**
 * Replays are rebuilt per server instance from ESPN, so one poll can come back without them
 * (one instance's ESPN call failed) while the next has them again. Keep a running replay
 * that drops out for a poll or two instead of flickering it off and on. `lastSeen` (fixture id →
 * ms) is updated in place; a replay missing for longer than `graceMs` is dropped.
 */
export function carryReplays(prev: FixtureView[] | undefined, next: FixtureView[], lastSeen: Map<string, number>, nowMs: number, graceMs = REPLAY_GRACE_MS): FixtureView[] {
  const ids = new Set(next.map((f) => f.id));
  for (const id of ids) lastSeen.set(id, nowMs);
  const carried = (prev ?? []).filter((f) => f.replay && f.phase !== "FT" && !ids.has(f.id) && nowMs - (lastSeen.get(f.id) ?? -Infinity) < graceMs);
  for (const [id, at] of lastSeen) if (!ids.has(id) && nowMs - at >= graceMs) lastSeen.delete(id);
  return carried.length ? [...next, ...carried] : next;
}
