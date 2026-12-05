"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FixtureView } from "@/lib/state-types";
import { LEAGUES } from "@/lib/leagues";
import { bestScore } from "@/lib/search";
import { Crest } from "./primitives";
import { useApp } from "./store";
import { isLive, kickoffTime, dayLabel, statusText } from "./fixture-utils";

/** Market words people search for → which of our market kinds they mean. */
const MARKET_WORDS: { words: string[]; label: string; test: (k: string) => boolean }[] = [
  { words: ["goal window", "next goal", "in play", "in-play", "window"], label: "In-play goal windows", test: (k) => k.startsWith("GW:") },
  { words: ["over", "under", "total", "goals", "points", "o/u"], label: "Over / under", test: (k) => k === "OU25" || k === "TOT" },
  { words: ["draw"], label: "Draw", test: (k) => k === "1X2:D" },
  { words: ["moneyline", "money line", "to win", "winner", "match result", "1x2", "result"], label: "Match result / moneyline", test: (k) => k.startsWith("1X2:") || k.startsWith("ML:") },
];


export function Search({ onDone }: { onDone?: () => void }) {
  const { state, setView, setFilter } = useApp();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const results = useMemo(() => {
    const t = q.trim();
    if (t.length < 1 || !state) return null;
    const fixtures = state.fixtures.filter((f) => !f.replay || isLive(f));
    // lossy: rank every fixture by its best team / league name match, live first, then soonest
    // a strong league match ("nba", "serie") also brings that league's fixtures (just behind team hits)
    const lgScore = new Map(LEAGUES.map((l) => [l.code, bestScore(t, [l.name, l.short, l.code])]));
    const scored = fixtures
      .map((f) => {
        const team = bestScore(t, [f.home.name, f.away.name, f.home.short, f.away.short, f.home.abbr, f.away.abbr]);
        const lg = lgScore.get(f.league) ?? 0;
        return { f, s: Math.max(team, lg >= 90 ? lg - 5 : 0) };
      })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || Number(isLive(b.f)) - Number(isLive(a.f)) || a.f.kickoff.localeCompare(b.f.kickoff))
      .slice(0, 8);
    const leaguesScored = LEAGUES.map((l) => ({ l, s: lgScore.get(l.code) ?? 0 }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 4);
    const kinds = MARKET_WORDS.map((m) => ({ m, s: t.length >= 2 ? bestScore(t, m.words) : 0 })).filter((x) => x.s >= 40);
    const markets = kinds.map(({ m: k, s: score }) => ({
      label: k.label,
      score,
      fixtures: fixtures.filter((f) => f.markets.some((m) => m.status === "open" && k.test(m.kind))).slice(0, 5),
    }));
    // show the best-matching kind of result first (a market word beats a team that merely contains it)
    const order = [
      { g: "teams" as const, s: scored[0]?.s ?? 0 },
      { g: "leagues" as const, s: leaguesScored[0]?.s ?? 0 },
      { g: "markets" as const, s: Math.max(0, ...markets.filter((m) => m.fixtures.length).map((m) => m.score)) },
    ]
      .sort((a, b) => b.s - a.s)
      .map((x) => x.g);
    return { teams: scored.map((x) => x.f), leagues: leaguesScored.map((x) => x.l), markets, order };
  }, [q, state]);

  const pick = (f: FixtureView) => {
    setView({ tab: "match", fixtureId: f.id });
    setQ("");
    setOpen(false);
    onDone?.();
  };
  const pickLeague = (code: string) => {
    setFilter(code);
    setView({ tab: "match" });
    setQ("");
    setOpen(false);
    onDone?.();
  };
  const empty = results && results.teams.length === 0 && results.leagues.length === 0 && results.markets.every((m) => m.fixtures.length === 0);

  return (
    <div ref={ref} className="relative w-full">
      <label className="relative block">
        <span className="sr-only">Search teams, leagues and markets</span>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            if (e.key === "Enter" && results?.teams[0]) pick(results.teams[0]);
          }}
          placeholder="Search teams, leagues, markets"
          className="h-10 w-full rounded-full bg-stand pl-10 pr-4 text-sm outline-none ring-1 ring-line placeholder:text-muted focus:ring-chalk/50"
        />
        <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </label>
      {open && results && (
        <div role="listbox" className="absolute left-0 right-0 top-12 z-50 max-h-[70dvh] overflow-y-auto rounded-l bg-stand p-2 shadow-2xl ring-1 ring-line">
          {empty && <p className="p-3 text-sm text-muted">Nothing matches &ldquo;{q}&rdquo; in the next three days.</p>}
          {results.order.map((g) =>
            g === "teams" ? (
              results.teams.length > 0 && (
                <ResultGroup key={g} title="Matches">
                  {results.teams.map((f) => (
                    <FixtureResult key={f.id} f={f} onPick={() => pick(f)} />
                  ))}
                </ResultGroup>
              )
            ) : g === "leagues" ? (
              results.leagues.length > 0 && (
                <ResultGroup key={g} title="Leagues">
                  {results.leagues.map((l) => (
                    <li key={l.code}>
                      <button onClick={() => pickLeague(l.code)} className="flex min-h-11 w-full items-center gap-3 rounded-m px-3 py-2 text-left hover:bg-faint">
                        <span className="grid h-7 w-7 place-items-center rounded-full bg-chalk">
                          <Crest src={l.logo} alt="" size={18} />
                        </span>
                        <span className="text-sm font-medium">{l.name}</span>
                      </button>
                    </li>
                  ))}
                </ResultGroup>
              )
            ) : (
              results.markets
                .filter((m) => m.fixtures.length > 0)
                .map((m) => (
                  <ResultGroup key={m.label} title={m.label}>
                    {m.fixtures.map((f) => (
                      <FixtureResult key={f.id} f={f} onPick={() => pick(f)} />
                    ))}
                  </ResultGroup>
                ))
            ),
          )}
        </div>
      )}
    </div>
  );
}

function ResultGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-1">
      <div className="px-3 pb-1 pt-1 text-xs text-muted">{title}</div>
      <ul>{children}</ul>
    </div>
  );
}

function FixtureResult({ f, onPick }: { f: FixtureView; onPick: () => void }) {
  return (
    <li>
      <button onClick={onPick} className="flex w-full items-center gap-3 rounded-m px-3 py-2 text-left hover:bg-faint">
        <Crest src={f.home.logo} alt="" size={20} />
        <Crest src={f.away.logo} alt="" size={20} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {f.home.short} v {f.away.short}
        </span>
        <span className={`shrink-0 text-xs num ${isLive(f) ? "font-semibold text-flare" : "text-muted"}`}>
          {f.phase === "pre" ? `${dayLabel(f.kickoff)} ${kickoffTime(f.kickoff)}` : isLive(f) ? `${f.score.home}–${f.score.away} ${statusText(f)}` : `${f.score.home}–${f.score.away}`}
        </span>
      </button>
    </li>
  );
}
