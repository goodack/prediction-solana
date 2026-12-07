"use client";
import type { FixtureView } from "@/lib/state-types";
import { LEAGUES, leagueByCode } from "@/lib/leagues";
import { prematchOpensAt } from "@/lib/schedule";
import { Crest, LiveDot, OddsButton, PriceFormatToggle } from "./primitives";
import { useApp } from "./store";
import { ReplayLauncher } from "./replay-launcher";
import { dayLabel, isLive, liveNearCertain, marketsOf, sortFixtures, statusText, twoWay, windowRange } from "./fixture-utils";

function opensAt(kickoff: string): string {
  const t = new Date(prematchOpensAt(kickoff) * 1000);
  return `${t.toLocaleDateString("en-GB", { weekday: "short" })} ${t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

/** What sits on the right of a row: prices, the live window, or how to get prices. */
function RowAction({ f }: { f: FixtureView }) {
  const { openBetting, opening, state } = useApp();
  const { home, draw, away, current, liveWin } = marketsOf(f);
  const live = isLive(f);
  const lg = leagueByCode(f.league);
  if (live && liveWin) {
    return (
      <div className="relative z-10 grid grid-cols-2 gap-1">
        <OddsButton fixture={f} market={liveWin} side="yes" compact />
        <OddsButton fixture={f} market={liveWin} side="no" compact />
      </div>
    );
  }
  if (live && current) {
    return (
      <div className="relative z-10 flex items-center gap-2">
        <span className="pointer-events-none text-right text-xs leading-tight text-muted">
          Goal
          <br />
          {windowRange(current)}
        </span>
        <OddsButton fixture={f} market={current} side="yes" compact />
      </div>
    );
  }
  if ((home || away) && !(live && twoWay(f))) {
    return twoWay(f) ? (
      <div className="relative z-10 grid grid-cols-2 gap-1">
        <OddsButton fixture={f} market={home} side="yes" compact />
        <OddsButton fixture={f} market={away} side="yes" compact />
      </div>
    ) : (
      <div className="relative z-10 grid grid-cols-3 gap-1">
        <OddsButton fixture={f} market={home} side="yes" compact />
        <OddsButton fixture={f} market={draw} side="yes" compact />
        <OddsButton fixture={f} market={away} side="yes" compact />
      </div>
    );
  }
  if (live && f.sport === "soccer" && f.phase !== "HT" && lg?.auto) return <span className="pointer-events-none w-[172px] text-right text-xs text-muted">Next window shortly</span>;
  if (live && twoWay(f) && (lg?.liveAuto || f.markets.length > 0))
    return <span className="pointer-events-none w-[172px] text-right text-xs text-muted">{liveNearCertain(f) ? "Result near-certain" : f.inBreak ? "Live odds at the restart" : "Live odds shortly"}</span>;
  if (f.phase !== "pre") return <span className="w-[172px]" />;
  const now = state?.serverTime ?? 0;
  const ko = new Date(f.kickoff).getTime() / 1000;
  if (now < prematchOpensAt(f.kickoff)) return <span className="pointer-events-none w-[172px] text-right text-xs text-muted">Odds from {opensAt(f.kickoff)}</span>;
  if (!lg?.auto && ko - now > 30 * 60) {
    return (
      <span className="flex w-[172px] justify-end">
        <button
          onClick={() => openBetting(f.id)}
          disabled={opening === f.id}
          className="relative z-10 h-11 rounded-s px-3 text-xs font-semibold text-chalk ring-1 ring-line lg:h-10 transition-colors hover:ring-chalk/40 disabled:opacity-60"
        >
          {opening === f.id ? "Opening" : "Open markets"}
        </button>
      </span>
    );
  }
  return <span className="w-[172px]" />;
}

function Row({ f, active, onSelect }: { f: FixtureView; active: boolean; onSelect: () => void }) {
  const live = isLive(f);
  const showScore = f.phase !== "pre";
  return (
    <div className={`group relative grid grid-cols-[1fr_auto] items-center gap-3 rounded-m px-3 py-2.5 transition-colors ${active ? "bg-stand" : "hover:bg-faint"}`}>
      <button type="button" onClick={onSelect} className="absolute inset-0 rounded-m" aria-label={`Open ${f.home.short} v ${f.away.short}`} />
      <div className="pointer-events-none min-w-0">
        <div className="mb-1 flex items-center gap-1.5 text-xs text-muted">
          {live && <LiveDot />}
          <span className={`num truncate ${live ? "font-semibold text-flare" : ""}`}>{statusText(f)}</span>
          {f.replay && <span className="rounded-full border border-line px-1.5 text-xs leading-4 text-muted">Replay</span>}
        </div>
        {[f.home, f.away].map((t, i) => (
          <div key={`${t.id}-${i}`} className="flex items-center gap-2 py-0.5">
            <Crest src={t.logo} alt={t.short} size={18} />
            <span className="truncate text-sm font-medium">{t.short}</span>
            {showScore && <span className="num ml-auto pl-2 text-sm font-semibold">{i === 0 ? f.score.home : f.score.away}</span>}
          </div>
        ))}
      </div>
      <RowAction f={f} />
    </div>
  );
}

/** "Top": what you can back now. Flagship leagues, any fixture with markets, and live in-play US games. */
export const isTop = (f: FixtureView) => !!leagueByCode(f.league)?.auto || f.markets.length > 0 || !!f.replay || (!!leagueByCode(f.league)?.liveAuto && isLive(f));

/** League chips: Top, All, then every league with fixtures in view. */
export function LeagueChips({ fixtures }: { fixtures: FixtureView[] }) {
  const { filter, setFilter } = useApp();
  const present = LEAGUES.filter((l) => fixtures.some((f) => f.league === l.code));
  const liveCount = (code?: string) => fixtures.filter((f) => isLive(f) && (!code || f.league === code)).length;
  return (
    <div
      role="tablist"
      aria-label="Leagues"
      className="scrollbar-thin -mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(to_right,black_85%,transparent)]"
    >
      {[{ code: "top", name: "Top", logo: "" }, { code: "all", name: "All", logo: "" }, ...present].map((l) => {
        const on = filter === l.code;
        const n = l.code === "top" ? fixtures.filter((f) => isLive(f) && isTop(f)).length : liveCount(l.code === "all" ? undefined : l.code);
        return (
          <button
            key={l.code}
            role="tab"
            aria-selected={on}
            onClick={() => setFilter(l.code)}
            className={`flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm transition-colors lg:h-9 ${on ? "bg-chalk text-night" : "bg-stand text-muted hover:text-chalk"}`}
          >
            {l.logo && (
              <span className="grid h-5 w-5 place-items-center rounded-full bg-chalk">
                <Crest src={l.logo} alt="" size={14} />
              </span>
            )}
            {"short" in l ? l.short : l.name}
            {n > 0 && <span className={`num text-xs ${on ? "text-night" : "text-flare"}`}>{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function FixtureList() {
  const { state, view, setView, filter } = useApp();
  if (!state) return <ListSkeleton />;
  const all = sortFixtures(state.fixtures);
  const fixtures = filter === "all" ? all : filter === "top" ? all.filter(isTop) : all.filter((f) => f.league === filter);
  const activeId = view.tab === "match" ? view.fixtureId : undefined;
  const select = (f: FixtureView) => setView({ tab: "match", fixtureId: f.id });
  const live = fixtures.filter(isLive);

  // per league (flagship first), then live / day sub-groups
  const order = new Map(LEAGUES.map((l, i) => [l.code, i]));
  const byLeague = new Map<string, FixtureView[]>();
  for (const f of fixtures.filter((x) => !isLive(x))) byLeague.set(f.league, [...(byLeague.get(f.league) ?? []), f]);
  const leagues = [...byLeague.keys()].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));

  return (
    <nav aria-label="Fixtures">
      <div className="mb-3 flex items-center justify-between gap-3 px-1 lg:hidden">
        <span className="text-sm text-muted">Show prices as</span>
        <PriceFormatToggle />
      </div>
      <LeagueChips fixtures={all} />
      <div className="space-y-5">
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
        <ReplayLauncher compact />
        {leagues.map((code) => {
          const fs = byLeague.get(code)!;
          const days = new Map<string, FixtureView[]>();
          for (const f of fs) {
            const k = f.phase === "FT" ? "Results" : dayLabel(f.kickoff);
            days.set(k, [...(days.get(k) ?? []), f]);
          }
          return (
            <section key={code}>
              <h2 className="mb-1 flex items-center gap-2 px-3 text-sm">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-chalk">
                  <Crest src={fs[0].leagueLogo} alt={fs[0].leagueName} size={16} />
                </span>
                <span className="font-medium text-chalk">{fs[0].leagueName}</span>
              </h2>
              {[...days.entries()].map(([day, dfs]) => (
                <div key={day}>
                  <div className="px-3 pb-0.5 pt-2 text-xs text-muted">{day}</div>
                  {dfs.map((f) => (
                    <Row key={f.id} f={f} active={f.id === activeId} onSelect={() => select(f)} />
                  ))}
                </div>
              ))}
            </section>
          );
        })}
        {fixtures.length === 0 && <p className="px-3 text-sm text-muted">No fixtures in the next three days.</p>}
      </div>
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
