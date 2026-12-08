"use client";
import { useState } from "react";
import { useApp } from "./store";
import { track } from "@/lib/client/analytics";

const SPORTS = [
  { code: "football", name: "Football" },
  { code: "nfl", name: "NFL" },
  { code: "nba", name: "NBA" },
  { code: "nhl", name: "NHL" },
] as const;

/**
 * Bet in play at any hour: replay a recent US game in accelerated time with live odds that
 * suspend on-chain on every score. One running replay per league (shared by everyone).
 */
export function ReplayLauncher({ compact = false }: { compact?: boolean }) {
  const { state, setView, pushReceipt } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  if (!state) return null;
  const running = (code: string) => state.fixtures.find((f) => f.replay && f.phase !== "FT" && f.phase !== "pre" && (code === "football" ? f.sport === "soccer" : f.league === code));
  const start = async (code: string) => {
    const r0 = running(code);
    if (r0) return setView({ tab: "match", fixtureId: r0.id });
    setBusy(code);
    try {
      const r = await fetch("/api/replay/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ league: code }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Couldn't start a replay");
      track("replay_started", { league: code, game: j.game, source: "launcher", joined: !!j.already });
      if (!j.already) pushReceipt({ title: `Replay: ${j.game}`, detail: `Starting now at ${j.speed}× speed, with in-play odds from the first minute.`, ok: true });
      setView({ tab: "match", fixtureId: j.id });
    } catch (e) {
      pushReceipt({ title: "Couldn't start a replay", detail: (e as Error).message, ok: false });
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className={`rounded-l bg-stand ${compact ? "mx-1 p-3" : "p-4 sm:p-5"}`} aria-labelledby="replay-h">
      <h2 id="replay-h" className={`font-display ${compact ? "text-title" : "text-lead"}`}>
        In play, any time
      </h2>
      <p className="mt-1 text-sm text-muted">Replay a recent game at 3 to 4× speed. In-play odds suspend on-chain on every goal or score, just like the real thing. ● means one is on: tap to join.</p>
      {/* 2×2 in a narrow card, one row of content-sized columns when four fit (labels never clip) */}
      <div className="@container mt-3">
        <div className="grid grid-cols-2 gap-2 @[18rem]:grid-cols-[repeat(4,auto)]">
          {SPORTS.map((s) => {
            const r = running(s.code);
            return (
              <button
                key={s.code}
                onClick={() => start(s.code)}
                title={r ? `Join the ${s.name} replay in progress` : `Start a ${s.name} replay`}
                disabled={busy !== null}
                className={`inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-m px-3 text-sm font-semibold transition-colors disabled:opacity-60 ${r ? "bg-flare text-night" : "bg-faint text-chalk ring-1 ring-line hover:ring-chalk/40"}`}
              >
                {busy === s.code ? (
                  "Starting"
                ) : (
                  <>
                    {r && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
                    {s.name}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
