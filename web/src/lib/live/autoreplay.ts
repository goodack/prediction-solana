/**
 * Scheduled replays: when no real EPL/UCL football is near, replay two recently finished
 * matches side by side at fixed evening slots (default 19:00 and 21:00 CET), so there is
 * always something to bet on (singles, in-play and a two-leg acca). Replay ids are
 * deterministic per slot, so concurrent loop ticks can't double-schedule.
 */
import type { MarketState } from "../chain/pmamm";
import type { Fixture } from "../feeds/types";
import { replayFixtureId } from "../feeds/replay";

export const REPLAY_SPEED = 3;
const CET_OFFSET_H = 1; // December: CET = UTC+1

export interface ReplayPlan {
  slotUnix: number;
  sources: Fixture[];
  ids: string[];
}

export function slotTimes(now: number, slotsCet = process.env.AUTO_REPLAY_SLOTS_CET ?? "19:00,21:00"): number[] {
  const d = new Date(now * 1000);
  return slotsCet
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [hh, mm] = s.split(":").map(Number);
      return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hh - CET_OFFSET_H, mm) / 1000);
    });
}

/** Decide whether to schedule a replay pair now (pure). */
export function planAutoReplay(now: number, fixtures: Fixture[], markets: MarketState[], slots = slotTimes(now)): ReplayPlan | null {
  const slot = slots.find((s) => now >= s - 20 * 60 && now <= s - 8 * 60);
  if (!slot) return null;
  // real football first: skip if a real fixture is live or kicks off within 2 h of the slot
  const real = fixtures.filter((f) => !f.replay);
  const busy = real.some((f) => {
    const ko = new Date(f.kickoff).getTime() / 1000;
    return f.phase === "1H" || f.phase === "HT" || f.phase === "2H" || (f.phase === "pre" && Math.abs(ko - slot) < 2 * 3600);
  });
  if (busy) return null;
  // already scheduled for this slot?
  if (markets.some((m) => m.parsed?.eventId.includes(`@${slot}x`))) return null;
  const recent = real
    .filter((f) => f.phase === "FT" && now - new Date(f.kickoff).getTime() / 1000 < 4 * 86_400)
    .sort((a, b) => b.goals.length - a.goals.length || b.kickoff.localeCompare(a.kickoff));
  // rotate through sources by slot so evenings differ
  const pick: Fixture[] = [];
  const offset = Math.floor(slot / 7200) % Math.max(1, recent.length);
  for (let i = 0; i < recent.length && pick.length < 2; i++) pick.push(recent[(offset + i) % recent.length]);
  if (pick.length === 0) return null;
  return { slotUnix: slot, sources: pick, ids: pick.map((f) => replayFixtureId({ espnId: f.espnId, startUnix: slot, speed: REPLAY_SPEED })) };
}
