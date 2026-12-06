import type { FixtureView, MarketView } from "@/lib/state-types";
import type { BallState } from "./primitives";
import { LIVE, modelHomeWin } from "@/lib/live/inplay";

/** US game in play whose result is close to certain (the house doesn't offer live odds then). */
export function liveNearCertain(f: FixtureView): boolean {
  if (f.phase !== "live" || !f.sport || f.sport === "soccer") return false;
  const seg = f.markets.filter((m) => m.kind.startsWith("LW:")).sort((a, b) => Number(b.kind.slice(3)) - Number(a.kind.slice(3)))[0];
  const pre = seg?.seedPrice ?? f.markets.find((m) => m.kind === "ML:H")?.seedPrice ?? 0.5;
  const p = f.winProb ?? modelHomeWin(f, pre);
  return p < LIVE.minP || p > LIVE.maxP;
}

export function marketsOf(f: FixtureView) {
  const by = (k: string) => f.markets.find((m) => m.kind === k);
  const windows = f.markets.filter((m) => m.kind.startsWith("GW:")).sort((a, b) => Number(a.kind.slice(3)) - Number(b.kind.slice(3)));
  const current = [...windows].reverse().find((w) => w.status === "open" || w.status === "suspended") ?? null;
  // in-play "To win" segments (US sports), oldest first; the live one is open or just suspended
  const segments = f.markets.filter((m) => m.kind.startsWith("LW:")).sort((a, b) => Number(a.kind.slice(3)) - Number(b.kind.slice(3)));
  const liveWin = [...segments].reverse().find((m) => m.status === "open" || m.status === "suspended") ?? null;
  return { home: by("1X2:H") ?? by("ML:H"), draw: by("1X2:D"), away: by("1X2:A") ?? by("ML:A"), ou: by("OU25"), tot: by("TOT"), windows, current, segments, liveWin };
}

export const isLive = (f: FixtureView) => f.phase === "1H" || f.phase === "2H" || f.phase === "HT" || f.phase === "live";
export const twoWay = (f: FixtureView) => f.sport && f.sport !== "soccer";

export function ballState(f: FixtureView): BallState {
  const { current, liveWin } = marketsOf(f);
  if (current?.status === "suspended" || liveWin?.status === "suspended") return "suspended";
  if (isLive(f)) return "live";
  if (f.phase === "FT" && f.markets.length > 0 && f.markets.every((m) => m.status === "settled")) return "settled";
  return "idle";
}

export function kickoffTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export function statusText(f: FixtureView): string {
  if (f.phase === "pre") return kickoffTime(f.kickoff);
  if (f.phase === "live") return f.detail || "Live";
  if (f.phase === "FT" && twoWay(f)) return f.detail || "Final";
  if (f.phase === "HT") return "Half-time";
  if (f.phase === "FT") return "Full time";
  return f.clock || `${f.minute}'`;
}

export function windowRange(m: MarketView): string {
  if (!m.window) return "";
  const end = m.window.end === 45 || m.window.end === 90 ? `${m.window.end}'+` : `${m.window.end}'`;
  return `${m.window.start}'–${end}`;
}

/** Sort: live first, then upcoming by kick-off, then recently finished. */
export function sortFixtures(fs: FixtureView[]): FixtureView[] {
  const rank = (f: FixtureView) => (isLive(f) ? 0 : f.phase === "pre" ? 1 : 2);
  return [...fs].sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.kickoff.localeCompare(a.kickoff) : a.kickoff.localeCompare(b.kickoff)));
}
