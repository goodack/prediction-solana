"use client";
import type { FixtureView } from "@/lib/state-types";
import { ReplayLauncher } from "./replay-launcher";
import { LEAGUES, SPORT_NAMES, leagueByCode } from "@/lib/leagues";
import { decimalOdds, sidePrice } from "@/lib/client/odds";
import { fmtPrice, usePriceFormat } from "@/lib/client/price-format";
import { Crest, LiveDot } from "./primitives";
import { LeagueChips } from "./fixture-list";
import { useApp } from "./store";
import { isLive, kickoffTime, marketsOf, statusText, twoWay, windowRange } from "./fixture-utils";

/** The link from a score to its markets: live window price, best price, or "Open markets". */
function MarketLink({ f }: { f: FixtureView }) {
  const { setView, openBetting, opening } = useApp();
  const fmt = usePriceFormat();
  const { current, home, away, liveWin } = marketsOf(f);
  const go = () => setView({ tab: "match", fixtureId: f.id });
  const lg = leagueByCode(f.league);
  let label: React.ReactNode;
  if (liveWin?.status === "open" && isLive(f)) {
    label = (
      <span className="flex gap-3">
        <span>
          {f.home.abbr} <span className="num font-semibold">{fmtPrice(decimalOdds(sidePrice(liveWin, "yes")), fmt)}</span>
        </span>
        <span>
          {f.away.abbr} <span className="num font-semibold">{fmtPrice(decimalOdds(sidePrice(liveWin, "no")), fmt)}</span>
        </span>
      </span>
    );
  } else if (liveWin?.status === "suspended" && isLive(f)) {
    label = <span className="font-semibold text-card">Suspended</span>;
  } else if (current?.status === "open") {
    const o = fmtPrice(decimalOdds(sidePrice(current, "yes")), fmt);
    label = (
      <>
        Goal {windowRange(current)} <span className="num font-semibold">{o}</span>
      </>
    );
  } else if (current?.status === "suspended") {
    label = <span className="font-semibold text-card">Suspended</span>;
  } else if ((home?.status === "open" || away?.status === "open") && home && away) {
    label = (
      <span className="flex gap-3">
        <span>
          {f.home.abbr} <span className="num font-semibold">{fmtPrice(decimalOdds(sidePrice(home, "yes")), fmt)}</span>
        </span>
        <span>
          {f.away.abbr} <span className="num font-semibold">{fmtPrice(decimalOdds(sidePrice(away, "yes")), fmt)}</span>
        </span>
      </span>
    );
  } else if (f.markets.length > 0) {
    label = f.markets.every((m) => m.status === "settled") ? "Settled" : "Markets";
  } else if (f.phase === "pre" && !lg?.auto) {
    return (
      <button onClick={() => openBetting(f.id)} disabled={opening === f.id} className="h-9 rounded-s px-3 text-xs font-semibold ring-1 ring-line hover:ring-chalk/40 disabled:opacity-60">
        {opening === f.id ? "Opening" : "Open markets"}
      </button>
    );
  } else {
    return (
      <button onClick={go} className="h-9 rounded-s px-3 text-xs text-muted hover:text-chalk">
        Match centre
      </button>
    );
  }
  return (
    <button onClick={go} className="h-9 rounded-s bg-night/60 px-3 text-xs ring-1 ring-line hover:ring-chalk/40">
      {label}
    </button>
  );
}

function ScoreCard({ f }: { f: FixtureView }) {
  const { setView } = useApp();
  const live = isLive(f);
  const lastGoal = f.goals[f.goals.length - 1];
  const sub = twoWay(f)
    ? f.venue
    : lastGoal
      ? `${lastGoal.side === "home" ? f.home.short : f.away.short} ${lastGoal.display}${lastGoal.player ? ` ${lastGoal.player}` : ""}`
      : f.venue;
  return (
    <li className="flex flex-col rounded-l bg-stand p-4">
      <button onClick={() => setView({ tab: "match", fixtureId: f.id })} className="text-left" aria-label={`${f.home.short} v ${f.away.short}`}>
        <div className="mb-3 flex items-center justify-between gap-2 text-xs text-muted">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-chalk">
              <Crest src={f.leagueLogo} alt="" size={13} />
            </span>
            <span className="truncate">{f.leagueName}</span>
          </span>
          <span className={`flex shrink-0 items-center gap-1.5 num ${live ? "font-semibold text-flare" : ""}`}>
            {live && f.phase !== "HT" && <LiveDot />}
            {f.phase === "pre" ? kickoffTime(f.kickoff) : statusText(f)}
          </span>
        </div>
        {(["home", "away"] as const).map((side) => {
          const lead = f.phase !== "pre" && f.score[side] > f.score[side === "home" ? "away" : "home"];
          return (
            <div key={side} className="flex items-center gap-3 py-1">
              <Crest src={f[side].logo} alt={f[side].short} size={26} />
              <span className={`min-w-0 flex-1 truncate ${lead ? "font-semibold" : ""}`}>{f[side].short}</span>
              {f.phase !== "pre" && <span className={`font-display num text-title ${lead ? "" : "text-muted"}`}>{f.score[side]}</span>}
            </div>
          );
        })}
      </button>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
        <span className="min-w-0 truncate text-xs text-muted">{sub}</span>
        <MarketLink f={f} />
      </div>
    </li>
  );
}

function Group({ title, fixtures, live = false }: { title: string; fixtures: FixtureView[]; live?: boolean }) {
  if (fixtures.length === 0) return null;
  // by sport, flagship order within
  const order = new Map(LEAGUES.map((l, i) => [l.code, i]));
  const sorted = [...fixtures].sort((a, b) => (order.get(a.league) ?? 99) - (order.get(b.league) ?? 99) || a.kickoff.localeCompare(b.kickoff));
  const sports = [...new Set(sorted.map((f) => f.sport))];
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 font-display text-h">
        {live && <LiveDot className="h-2.5 w-2.5" />}
        {title}
        <span className="num text-lead text-muted">{fixtures.length}</span>
      </h2>
      {sports.map((sp) => (
        <div key={sp} className="space-y-2">
          {sports.length > 1 && <h3 className="text-sm text-muted">{SPORT_NAMES[sp]}</h3>}
          <ul className="grid gap-2 sm:grid-cols-2">
            {sorted
              .filter((f) => f.sport === sp)
              .map((f) => (
                <ScoreCard key={f.id} f={f} />
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** Live scores + sports data across every covered league, each linked to its markets. */
export function LiveScores() {
  const { state, filter } = useApp();
  if (!state) return <div className="h-72 animate-pulse rounded-l bg-stand motion-reduce:animate-none" />;
  const all = state.fixtures.filter((f) => !f.replay || isLive(f));
  // live scores cover every league; "Top" means everything here
  const fs = filter === "all" || filter === "top" ? all : all.filter((f) => f.league === filter);
  const now = state.serverTime * 1000;
  const live = fs.filter(isLive);
  const soon = fs.filter((f) => f.phase === "pre" && new Date(f.kickoff).getTime() - now < 6 * 3600_000);
  const results = fs.filter((f) => f.phase === "FT" && now - new Date(f.kickoff).getTime() < 18 * 3600_000).reverse();
  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <h1 className="font-display text-dl">Live scores</h1>
        <div className="lg:hidden">
          <LeagueChips fixtures={all} />
        </div>
      </header>
      {live.length === 0 && <p className="rounded-l bg-stand p-4 text-muted">Nothing in play right now. Here&apos;s what starts next, or start a replay.</p>}
      <ReplayLauncher />
      <Group title="In play" fixtures={live} live />
      <Group title="Starting soon" fixtures={soon} />
      <Group title="Results" fixtures={results} />
    </div>
  );
}
