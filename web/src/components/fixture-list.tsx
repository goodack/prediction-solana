"use client";
import type { FixtureView } from "@/lib/state-types";
import { Crest, LiveDot, OddsButton } from "./primitives";
import { useApp } from "./store";
import { prematchOpensAt } from "@/lib/schedule";
import { dayLabel, isLive, marketsOf, sortFixtures, statusText, windowRange } from "./fixture-utils";

function opensAt(kickoff: string): string {
  const t = new Date(prematchOpensAt(kickoff) * 1000);
  return `${t.toLocaleDateString("en-GB", { weekday: "short" })} ${t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

function Row({ f, active, onSelect }: { f: FixtureView; active: boolean; onSelect: () => void }) {
  const { home, draw, away, current } = marketsOf(f);
  const live = isLive(f);
  const showScore = f.phase !== "pre";
  return (
    <div className={`group relative grid grid-cols-[1fr_auto] items-center gap-3 rounded-m px-3 py-2.5 transition-colors ${active ? "bg-stand" : "hover:bg-faint"}`}>
      <button type="button" onClick={onSelect} className="absolute inset-0 rounded-m" aria-label={`Open ${f.home.short} v ${f.away.short}`} />
      <div className="pointer-events-none min-w-0">
        <div className="mb-1 flex items-center gap-1.5 text-xs text-muted">
          {live && <LiveDot />}
          <span className={`num ${live ? "font-semibold text-flare" : ""}`}>{statusText(f)}</span>
          {f.replay && <span className="rounded-full border border-line px-1.5 text-[10px] leading-4 text-muted">Replay</span>}
        </div>
        {[f.home, f.away].map((t, i) => (
          <div key={t.id} className="flex items-center gap-2 py-0.5">
            <Crest src={t.logo} alt={t.short} size={18} />
            <span className="truncate text-sm font-medium">{t.short}</span>
            {showScore && <span className="num ml-auto pl-2 text-sm font-semibold">{i === 0 ? f.score.home : f.score.away}</span>}
          </div>
        ))}
      </div>
      {live && current ? (
        <div className="relative z-10 flex items-center gap-2">
          <span className="pointer-events-none text-right text-xs leading-tight text-muted">
            Goal
            <br />
            {windowRange(current)}
          </span>
          <OddsButton fixture={f} market={current} side="yes" compact />
        </div>
      ) : live && f.phase !== "HT" ? (
        <span className="pointer-events-none w-[172px] text-right text-xs text-muted">Next window shortly</span>
      ) : home || draw || away ? (
        <div className="relative z-10 grid grid-cols-3 gap-1">
          <OddsButton fixture={f} market={home} side="yes" compact />
          <OddsButton fixture={f} market={draw} side="yes" compact />
          <OddsButton fixture={f} market={away} side="yes" compact />
        </div>
      ) : f.phase === "pre" ? (
        <span className="pointer-events-none w-[172px] text-right text-xs text-muted">Odds from {opensAt(f.kickoff)}</span>
      ) : (
        <span className="w-[172px]" />
      )}
    </div>
  );
}

export function FixtureList() {
  const { state, view, setView } = useApp();
  if (!state) return <ListSkeleton />;
  const fixtures = sortFixtures(state.fixtures);
  const live = fixtures.filter(isLive);
  const rest = fixtures.filter((f) => !isLive(f));
  const groups = new Map<string, FixtureView[]>();
  for (const f of rest) {
    const key = `${f.phase === "FT" ? "Results" : dayLabel(f.kickoff)}|${f.league}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const activeId = view.tab === "match" ? view.fixtureId : undefined;
  const select = (f: FixtureView) => setView({ tab: "match", fixtureId: f.id });

  return (
    <nav aria-label="Fixtures" className="space-y-5">
      {live.length > 0 && (
        <section>
          <h2 className="mb-1 flex items-center gap-2 px-3 font-display text-lead text-chalk">
            <LiveDot /> In play
          </h2>
          {live.map((f) => (
            <Row key={f.id} f={f} active={f.id === activeId} onSelect={() => select(f)} />
          ))}
        </section>
      )}
      {[...groups.entries()].map(([key, fs]) => {
        const [day] = key.split("|");
        return (
          <section key={key}>
            <h2 className="mb-1 flex items-center gap-2 px-3 text-sm text-muted">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-chalk">
                <Crest src={fs[0].leagueLogo} alt={fs[0].leagueName} size={16} />
              </span>
              <span className="font-medium text-chalk">{fs[0].leagueName}</span>
              <span>{day}</span>
            </h2>
            {fs.map((f) => (
              <Row key={f.id} f={f} active={f.id === activeId} onSelect={() => select(f)} />
            ))}
          </section>
        );
      })}
      {fixtures.length === 0 && <p className="px-3 text-sm text-muted">No Premier League or Champions League fixtures in the next three days.</p>}
    </nav>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2 px-3" aria-busy>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-m bg-faint motion-reduce:animate-none" />
      ))}
    </div>
  );
}
