import type { StateView } from "../state-types";

const IN_PLAY = new Set(["1H", "HT", "2H", "live"]);

/**
 * Is anything moving that a visitor should see within seconds? A game with our markets in play
 * (real or replay), a suspended market, or a market about to close. Everything else (pre-match
 * prices, tomorrow's fixtures) can refresh slowly: every /api/state miss costs RPC quota.
 */
export function somethingLive(s: StateView | null): boolean {
  if (!s) return true;
  const now = s.serverTime;
  return s.fixtures.some(
    (f) =>
      (IN_PLAY.has(f.phase) && f.markets.length > 0) ||
      f.markets.some((m) => m.status === "suspended" || (m.status === "open" && m.endTs > now && m.endTs - now < 120)),
  );
}

/**
 * Call `fn` now and then every `every()` ms, one call at a time, and not at all while the tab is
 * hidden (it resumes straight away when the tab comes back). Returns a stop function.
 */
export function poll(fn: () => Promise<void>, every: () => number): () => void {
  let stopped = false;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    if (stopped || busy) return;
    clearTimeout(timer);
    if (document.hidden) return; // visibilitychange restarts it
    busy = true;
    try {
      await fn();
    } finally {
      busy = false;
    }
    if (!stopped && !document.hidden) timer = setTimeout(run, every());
  };
  const onVisible = () => {
    if (!document.hidden) void run();
  };
  document.addEventListener("visibilitychange", onVisible);
  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
