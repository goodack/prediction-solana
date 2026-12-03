// Poller -> normalised MatchEvent stream.
// Two loops per match:
//   fast loop  (scoreboard, ~2s): cheap score/status diff -> "score_change" so the
//              market engine can SUSPEND immediately.
//   rich loop  (summary, ~3s):    typed events (goal/card/HT/FT/TD/FG) with team+minute
//              -> UI feed + reprice/re-open + settlement inputs.
// Dedupe by event id; emits each event exactly once.

import { fetchScoreboard, fetchSummary, normalise } from "./espn.ts";
import type { MatchEvent, Sport } from "./types.ts";

export interface StreamOpts {
  sport: Sport;
  league: string;          // "eng.1" | "nfl" | "all" (any soccer league)
  eventId: string;
  summaryMs?: number;
  scoreboardMs?: number;
  onEvent: (e: MatchEvent) => void;
  onError?: (err: unknown) => void;
  // raw per-source observations (for latency comparison between endpoints)
  onObserve?: (o: { via: string; kind: string; value: string; at: string }) => void;
}

export function startMatchStream(o: StreamOpts): () => void {
  const seen = new Set<string>();
  // per-source state: summary and scoreboard disagree on status names
  // (soccer/all scoreboard says STATUS_IN_PROGRESS while summary says STATUS_SECOND_HALF)
  const state: Record<string, { score: { home: number; away: number }; status: string }> = {};
  let stopped = false;

  const emit = (e: MatchEvent) => {
    if (seen.has(e.id)) return;
    seen.add(e.id);
    if (e.sourceTs) e.lagMs = Date.parse(e.seenAt) - Date.parse(e.sourceTs);
    o.onEvent(e);
  };

  const scoreTick = (home: number, away: number, rawStatus: string, clock: string | undefined, via: string) => {
    // ESPN flaps between STATUS_IN_PROGRESS and STATUS_SECOND_HALF on consecutive polls
    // (observed live 2 Dec) -> collapse in-play statuses into one phase.
    const status = /FIRST_HALF|SECOND_HALF|IN_PROGRESS|EXTRA_TIME|OVERTIME/.test(rawStatus) ? "IN_PLAY" : rawStatus;
    const seenAt = new Date().toISOString();
    const prev = state[via];
    state[via] = { score: { home, away }, status };
    if (!prev) return; // first observation = baseline
    const changed = home !== prev.score.home || away !== prev.score.away;
    if (changed) {
      o.onObserve?.({ via, kind: "score", value: `${home}-${away}`, at: seenAt });
      const down = home < prev.score.home || away < prev.score.away;
      // id is source-agnostic so the FIRST source to see a score wins; the other is deduped
      emit({
        id: `espn:${o.eventId}:score:${home}-${away}`,
        matchId: `espn:${o.eventId}`, sport: o.sport,
        type: down ? "var" : "score_change",
        team: home > prev.score.home ? "home" : away > prev.score.away ? "away" : undefined,
        minute: clock, score: { home, away }, detail: `first seen via ${via}`, seenAt, source: "espn",
      });
    }
    if (status !== prev.status) {
      o.onObserve?.({ via, kind: "status", value: status, at: seenAt });
      emit({
        id: `espn:${o.eventId}:${via}:status:${status}`,
        matchId: `espn:${o.eventId}`, sport: o.sport, type: "status",
        minute: clock, score: { home, away }, detail: `${prev.status} -> ${status} (${via})`,
        seenAt, source: "espn",
      });
    }
  };

  const richLoop = async () => {
    while (!stopped) {
      try {
        const s = await fetchSummary(o.sport, o.league, o.eventId);
        const { meta, events } = normalise(s, o.sport);
        for (const e of events) emit(e);
        scoreTick(meta.score.home, meta.score.away, meta.status, meta.clock, "summary");
      } catch (err) { o.onError?.(err); }
      await sleep(o.summaryMs ?? 3000);
    }
  };

  const fastLoop = async () => {
    while (!stopped) {
      try {
        const sb = await fetchScoreboard(o.sport, o.league);
        const ev = (sb.events ?? []).find((e: any) => e.id === o.eventId);
        if (ev) {
          const c = ev.competitions[0];
          const h = c.competitors.find((x: any) => x.homeAway === "home");
          const a = c.competitors.find((x: any) => x.homeAway === "away");
          scoreTick(Number(h.score), Number(a.score), ev.status.type.name, ev.status.displayClock, "scoreboard");
        }
      } catch (err) { o.onError?.(err); }
      await sleep(o.scoreboardMs ?? 2000);
    }
  };

  richLoop();
  fastLoop();
  return () => { stopped = true; };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
