"use client";
/**
 * Match centre data: line-ups on a chalk-on-night pitch in their real formations, a shot map
 * (goals are Flare balls, like the one in our mark) and team stats. No player movement.
 */
import { useEffect, useState } from "react";
import type { MatchData, PitchPlayer, Shot, StatRow } from "@/lib/feeds/matchdata";
import type { FixtureView } from "@/lib/state-types";
import { Crest } from "./primitives";
import { isLive } from "./fixture-utils";

type Data = MatchData & { replayHidden?: boolean };

function useMatchData(f: FixtureView): Data | null {
  const [data, setData] = useState<Data | null>(null);
  const live = isLive(f);
  useEffect(() => {
    let alive = true;
    setData(null);
    const load = async () => {
      try {
        const r = await fetch(`/api/match?id=${encodeURIComponent(f.id)}`, { cache: "no-store" });
        if (r.ok && alive) setData(await r.json());
      } catch {
        /* keep last */
      }
    };
    load();
    const t = live ? setInterval(load, 15_000) : undefined;
    return () => {
      alive = false;
      if (t) clearInterval(t);
    };
  }, [f.id, live]);
  return data;
}

// ------------------------------------------------------------------------- pitch

const LINE = "rgb(243 239 230 / 0.24)";

/** Pitch markings in metres (105 × 68), drawn horizontally; rotated for phones. */
function Markings() {
  const box = (x: number, w: number, h: number) => <rect x={x} y={34 - h / 2} width={w} height={h} fill="none" stroke={LINE} strokeWidth={0.3} />;
  return (
    <g>
      <rect x={0} y={0} width={105} height={68} fill="none" stroke={LINE} strokeWidth={0.35} />
      <line x1={52.5} y1={0} x2={52.5} y2={68} stroke={LINE} strokeWidth={0.3} />
      <circle cx={52.5} cy={34} r={9.15} fill="none" stroke={LINE} strokeWidth={0.3} />
      <circle cx={52.5} cy={34} r={0.4} fill={LINE} />
      {box(0, 16.5, 40.32)}
      {box(105 - 16.5, 16.5, 40.32)}
      {box(0, 5.5, 18.32)}
      {box(105 - 5.5, 5.5, 18.32)}
      <circle cx={11} cy={34} r={0.35} fill={LINE} />
      <circle cx={94} cy={34} r={0.35} fill={LINE} />
      <path d="M 16.5 26.69 A 9.15 9.15 0 0 1 16.5 41.31" fill="none" stroke={LINE} strokeWidth={0.3} />
      <path d="M 88.5 26.69 A 9.15 9.15 0 0 0 88.5 41.31" fill="none" stroke={LINE} strokeWidth={0.3} />
      {/* goals */}
      <rect x={-1.6} y={34 - 3.66} width={1.6} height={7.32} fill="none" stroke={LINE} strokeWidth={0.3} />
      <rect x={105} y={34 - 3.66} width={1.6} height={7.32} fill="none" stroke={LINE} strokeWidth={0.3} />
    </g>
  );
}

function Player({ p, side, vertical }: { p: PitchPlayer; side: "home" | "away"; vertical: boolean }) {
  // a keeper's name goes above the disc on the wide pitch, clear of his centre-back's
  const above = !vertical && (p.pos === "G" || p.pos === "GK");
  const label = p.short.length > 11 ? p.short.slice(0, 10) + "…" : p.short;
  const fs = vertical ? 2.5 : 2.2;
  return (
    <g opacity={p.subbedOut ? 0.55 : 1}>
      <title>{`${p.name} (${p.number})${p.subbedOut ? ", substituted" : ""}`}</title>
      <circle cx={0} cy={0} r={2.4} fill={side === "home" ? "#F3EFE6" : "#18212B"} stroke="#F3EFE6" strokeWidth={side === "home" ? 0 : 0.35} />
      <text y={0.85} textAnchor="middle" fontSize={2.3} fontWeight={600} fill={side === "home" ? "#0A0E13" : "#F3EFE6"} style={{ fontVariantNumeric: "tabular-nums" }}>
        {p.number}
      </text>
      <text y={above ? -3.4 : 4.9} textAnchor="middle" fontSize={fs} fill="rgb(243 239 230 / 0.82)">
        {label}
      </text>
    </g>
  );
}

function ShotMark({ s }: { s: Shot }) {
  const t = `${s.minute} ${s.player}: ${s.outcome === "goal" ? "goal" : s.outcome === "on" ? "on target" : s.outcome === "off" ? "off target" : "blocked"}`;
  if (s.outcome === "goal")
    return (
      <g>
        <title>{t}</title>
        <circle r={1.7} fill="#FF5A1F" stroke="#0A0E13" strokeWidth={0.3} />
      </g>
    );
  if (s.outcome === "on")
    return (
      <g>
        <title>{t}</title>
        <circle r={1.05} fill="#F3EFE6" />
      </g>
    );
  if (s.outcome === "off")
    return (
      <g>
        <title>{t}</title>
        <circle r={1.0} fill="none" stroke="#F3EFE6" strokeWidth={0.3} />
      </g>
    );
  return (
    <g stroke="rgb(243 239 230 / 0.6)" strokeWidth={0.3}>
      <title>{t}</title>
      <line x1={-0.8} y1={-0.8} x2={0.8} y2={0.8} />
      <line x1={-0.8} y1={0.8} x2={0.8} y2={-0.8} />
    </g>
  );
}

function Pitch({ data, mode, vertical }: { data: Data; mode: "lineups" | "shots"; vertical: boolean }) {
  // horizontal: home goal left, attacking right. Vertical (phones): home goal at the bottom.
  const at = (x: number, y: number) => (vertical ? `translate(${y} ${105 - x})` : `translate(${x} ${y})`);
  const L = data.lineups;
  return (
    <svg viewBox={vertical ? "-2 -2 72 109" : "-2 -2 109 72"} className="block w-full" role="img" aria-label={mode === "lineups" ? "Line-ups" : "Shot map"}>
      <g transform={vertical ? "translate(0 105) rotate(-90)" : undefined}>
        <Markings />
      </g>
      {mode === "lineups" && L && (
        <>
          {L.home.starters.map((p, i) => (
            <g key={`h${i}`} transform={at(p.x, p.y)}>
              <Player p={p} side="home" vertical={vertical} />
            </g>
          ))}
          {L.away.starters.map((p, i) => (
            <g key={`a${i}`} transform={at(p.x, p.y)}>
              <Player p={p} side="away" vertical={vertical} />
            </g>
          ))}
        </>
      )}
      {mode === "shots" &&
        [...data.shots]
          .sort((a, b) => (a.outcome === "goal" ? 1 : 0) - (b.outcome === "goal" ? 1 : 0))
          .map((s, i) => (
            <g key={i} transform={at(s.x, s.y)}>
              <ShotMark s={s} />
            </g>
          ))}
    </svg>
  );
}

function TeamTag({ name, logo, formation, align = "start" }: { name: string; logo: string; formation?: string; align?: "start" | "end" }) {
  return (
    <div className={`flex items-center gap-2 ${align === "end" ? "flex-row-reverse text-right" : ""}`}>
      <Crest src={logo} alt={name} size={22} />
      <span className="font-medium">{name}</span>
      {formation && <span className="text-sm text-muted num">{formation}</span>}
    </div>
  );
}

function ShotLegend({ data, f }: { data: Data; f: FixtureView }) {
  const count = (side: "home" | "away", o?: Shot["outcome"]) => data.shots.filter((s) => s.side === side && (!o || s.outcome === o)).length;
  const items: [Shot["outcome"], string][] = [["goal", "Goal"], ["on", "On target"], ["off", "Off target"], ["blocked", "Blocked"]];
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-muted">
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {items.map(([o, label]) => (
          <li key={o} className="flex items-center gap-1.5">
            <svg viewBox="-2 -2 4 4" className="h-3 w-3" aria-hidden>
              <ShotMark s={{ outcome: o } as Shot} />
            </svg>
            {label}
          </li>
        ))}
      </ul>
      <span className="num">
        {f.home.short} {count("home")} shots, {f.away.short} {count("away")}
      </span>
    </div>
  );
}

function MatchPitch({ f, data }: { f: FixtureView; data: Data | null }) {
  const [mode, setMode] = useState<"lineups" | "shots">("lineups");
  if (f.sport !== "soccer") return null;
  const L = data?.lineups;
  const hasShots = (data?.shots.length ?? 0) > 0;
  const view = mode === "shots" && hasShots ? "shots" : "lineups";
  return (
    <section aria-labelledby="pitch-h" className="rounded-l bg-stand p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="pitch-h" className="font-display text-lead">
          {view === "shots" ? "Shot map" : "Line-ups"}
        </h2>
        {L && hasShots && (
          <div role="tablist" aria-label="Pitch view" className="flex rounded-full bg-night/60 p-1 text-sm">
            {(["lineups", "shots"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={view === m}
                onClick={() => setMode(m)}
                className={`h-11 rounded-full px-4 font-medium transition-colors sm:h-9 ${view === m ? "bg-chalk text-night" : "text-muted hover:text-chalk"}`}
              >
                {m === "lineups" ? "Line-ups" : "Shots"}
              </button>
            ))}
          </div>
        )}
      </div>
      {!data ? (
        <div className="aspect-[105/68] animate-pulse rounded-m bg-night/60 motion-reduce:animate-none" />
      ) : !L && !hasShots ? (
        <p className="text-sm text-muted">{f.phase === "pre" ? "Line-ups are announced about an hour before kick-off." : "No line-up data for this match."}</p>
      ) : (
        <>
          {/* desktop: horizontal, home left; phone: vertical, home at the bottom */}
          <div className="hidden sm:block">
            <div className="mb-2 flex items-center justify-between">
              <TeamTag name={f.home.short} logo={f.home.logo} formation={L?.home.formation} />
              <TeamTag name={f.away.short} logo={f.away.logo} formation={L?.away.formation} align="end" />
            </div>
            <div className="rounded-m bg-night px-2 py-2">
              <Pitch data={data} mode={view} vertical={false} />
            </div>
          </div>
          <div className="sm:hidden">
            <div className="mb-2">
              <TeamTag name={f.away.short} logo={f.away.logo} formation={L?.away.formation} />
            </div>
            <div className="rounded-m bg-night px-2 py-2">
              <Pitch data={data} mode={view} vertical />
            </div>
            <div className="mt-2">
              <TeamTag name={f.home.short} logo={f.home.logo} formation={L?.home.formation} />
            </div>
          </div>
          {view === "shots" && (
            <div className="mt-3">
              <ShotLegend data={data} f={f} />
            </div>
          )}
          {view === "lineups" && L && (
            <details className="mt-3 text-sm">
              <summary className="-mx-1 cursor-pointer rounded-s px-1 py-3 text-muted hover:text-chalk">Substitutes</summary>
              <div className="mt-2 grid grid-cols-2 gap-4">
                {([L.home, L.away] as const).map((t, i) => (
                  <ul key={i} className="space-y-1">
                    {t.bench.map((b) => (
                      <li key={b.name} className="flex gap-2">
                        <span className="w-6 text-right text-muted num">{b.number}</span>
                        <span className={b.subbedIn ? "" : "text-muted"}>{b.name}</span>
                        {b.subbedIn && <span className="text-xs text-muted">came on</span>}
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------------- stats

function StatLine({ r, big = false }: { r: StatRow; big?: boolean }) {
  // records and streaks ("6-4", "W2") aren't quantities: no bar for them
  const comparable = ![r.home, r.away].some((v) => /[a-z]/i.test(v.replace(/%$/, "")) || /^\d+-\d+$/.test(v));
  const total = r.homeNum + r.awayNum;
  const hp = total > 0 ? (r.homeNum / total) * 100 : 50;
  const lead = !comparable || r.homeNum === r.awayNum ? 0 : r.homeNum > r.awayNum ? -1 : 1;
  return (
    <li className="py-2">
      <div className="mb-1.5 grid grid-cols-[1fr_auto_1fr] items-baseline gap-3">
        <span className={`num ${big ? "font-display text-h" : "text-sm font-semibold"} ${lead === 1 ? "text-muted" : ""}`}>{r.home}</span>
        <span className="text-center text-xs text-muted">{r.label}</span>
        <span className={`num text-right ${big ? "font-display text-h" : "text-sm font-semibold"} ${lead === -1 ? "text-muted" : ""}`}>{r.away}</span>
      </div>
      {comparable && (
        <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          <span className="rounded-l-full bg-chalk" style={{ width: `${hp}%` }} />
          <span className="flex-1 rounded-r-full bg-chalk/30" />
        </div>
      )}
    </li>
  );
}

function MatchStats({ f, data }: { f: FixtureView; data: Data | null }) {
  if (!data) return null;
  if (data.replayHidden) {
    return (
      <section className="rounded-l bg-stand p-4 sm:p-5">
        <h2 className="mb-2 font-display text-lead">Match stats</h2>
        <p className="text-sm text-muted">In a replay, match stats appear at full time.</p>
      </section>
    );
  }
  // rows where neither side has anything (0–0 sendings off) are noise
  const stats = data.stats.filter((r) => r.key === "possessionPct" || r.homeNum + r.awayNum > 0);
  if (stats.length === 0) return null;
  const [first, ...rest] = stats;
  const bigFirst = first.key === "possessionPct";
  return (
    <section aria-labelledby="stats-h" className="rounded-l bg-stand p-4 sm:p-5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="stats-h" className="font-display text-lead">
          {f.phase === "pre" ? "Season form" : "Match stats"}
        </h2>
        <span className="flex items-center gap-3 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-chalk" />
            {f.home.short}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-chalk/30" />
            {f.away.short}
          </span>
        </span>
      </div>
      <ul className="divide-y divide-line">
        <StatLine r={first} big={bigFirst} />
        {rest.map((r) => (
          <StatLine key={r.key} r={r} />
        ))}
      </ul>
    </section>
  );
}

/** Pitch (football) and stats (every sport) for one fixture, from one shared fetch. */
export function MatchData({ f }: { f: FixtureView }) {
  const data = useMatchData(f);
  return (
    <>
      <MatchPitch f={f} data={data} />
      <MatchStats f={f} data={data} />
    </>
  );
}
