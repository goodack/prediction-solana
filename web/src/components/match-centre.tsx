"use client";
import type { FixtureView, MarketView } from "@/lib/state-types";
import { Crest, LiveDot, LogoBall, OddsButton } from "./primitives";
import { useApp } from "./store";
import { ballState, isLive, kickoffTime, dayLabel, liveNearCertain, marketsOf, twoWay, windowRange } from "./fixture-utils";
import { decimalOdds } from "@/lib/client/odds";
import { fmtPrice, usePriceFormat } from "@/lib/client/price-format";
import { leagueByCode } from "@/lib/leagues";
import { MatchData } from "./match-data";
import { prematchOpensAt } from "@/lib/schedule";

const BALL_TEXT = { live: "Markets live", suspended: "Suspended", settled: "All settled", idle: "Pre-match" } as const;

function Scoreboard({ f }: { f: FixtureView }) {
  const state = ballState(f);
  const live = isLive(f);
  return (
    <header className="relative overflow-hidden rounded-l bg-stand">
      <div className="flex items-center justify-between px-4 pt-3 text-sm text-muted sm:px-6">
        <span className="flex items-center gap-2">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-chalk">
            <Crest src={f.leagueLogo} alt={f.leagueName} size={16} />
          </span>
          {f.leagueName}
          {f.replay && <span className="rounded-full border border-line px-2 text-xs">Replay</span>}
        </span>
        <span className={`flex items-center gap-1.5 ${state === "suspended" ? "text-card" : state === "settled" ? "text-proof" : ""}`}>
          <LogoBall state={state} size={20} />
          {f.markets.length === 0 ? (isLive(f) ? "Live" : f.phase === "FT" ? "Full time" : "Pre-match") : BALL_TEXT[state]}
        </span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 pb-5 pt-4 sm:gap-6 sm:px-6">
        <Side name={f.home.short} logo={f.home.logo} align="end" />
        <div className="flex min-w-28 flex-col items-center">
          {f.phase === "pre" ? (
            <>
              <span className="font-display text-dl num">{kickoffTime(f.kickoff)}</span>
              <span className="mt-1 text-sm text-muted">{dayLabel(f.kickoff)}</span>
            </>
          ) : (
            <>
              <span className="font-display num text-dxl leading-none sm:text-[4.768rem]" aria-label={`Score ${f.score.home} ${f.score.away}`}>
                {f.score.home}
                <span className="mx-2 text-muted">–</span>
                {f.score.away}
              </span>
              <span className={`mt-2 flex items-center gap-1.5 text-sm ${live && f.phase !== "HT" ? "font-semibold text-flare" : "text-muted"}`}>
                {live && f.phase !== "HT" && <LiveDot />}
                {f.phase === "HT" ? "Half-time" : f.phase === "FT" ? (twoWay(f) ? f.detail || "Final" : "Full time") : f.phase === "live" ? f.detail : f.clock}
              </span>
            </>
          )}
        </div>
        <Side name={f.away.short} logo={f.away.logo} align="start" />
      </div>
      {f.phase !== "pre" && (twoWay(f) ? <LineScore f={f} /> : <MinuteTrack f={f} />)}
    </header>
  );
}

function Side({ name, logo, align }: { name: string; logo: string; align: "start" | "end" }) {
  return (
    <div className={`flex min-w-0 flex-col items-center gap-2 sm:flex-row ${align === "end" ? "sm:flex-row-reverse sm:text-right" : ""}`}>
      <Crest src={logo} alt={name} size={56} className="sm:h-16 sm:w-16" />
      <span className="font-display line-clamp-2 text-center text-title sm:text-left sm:text-h">{name}</span>
    </div>
  );
}

/** Period-by-period scores for US sports (quarters / periods / halves). */
function LineScore({ f }: { f: FixtureView }) {
  const n = Math.max(f.periods?.home.length ?? 0, f.periods?.away.length ?? 0);
  if (!n) return null;
  const label = (i: number) => (f.sport === "hockey" ? (i < 3 ? `P${i + 1}` : i === 3 ? "OT" : "SO") : i < 4 ? `Q${i + 1}` : `OT${i > 4 ? i - 3 : ""}`);
  return (
    <div className="overflow-x-auto px-4 pb-4 sm:px-6">
      <table className="w-full text-sm num" aria-label="Line score">
        <thead>
          <tr className="text-xs text-muted">
            <th className="py-1 text-left font-normal" />
            {Array.from({ length: n }).map((_, i) => (
              <th key={i} className="w-10 py-1 text-right font-normal">
                {label(i)}
              </th>
            ))}
            <th className="w-12 py-1 text-right font-normal">T</th>
          </tr>
        </thead>
        <tbody>
          {(["home", "away"] as const).map((side) => (
            <tr key={side} className="border-t border-line">
              <td className="py-1.5">
                <span className="flex items-center gap-2">
                  <Crest src={f[side].logo} alt={f[side].short} size={16} />
                  {f[side].abbr}
                </span>
              </td>
              {Array.from({ length: n }).map((_, i) => (
                <td key={i} className="py-1.5 text-right text-muted">
                  {f.periods?.[side][i] ?? ""}
                </td>
              ))}
              <td className="py-1.5 text-right font-semibold">{f.score[side]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 0–90 minute track: elapsed time, goals, and the current goal window. */
function MinuteTrack({ f }: { f: FixtureView }) {
  const { current, windows } = marketsOf(f);
  const pos = (m: number) => `${Math.min(100, Math.max(0, (m / 90) * 100))}%`;
  const elapsed = f.phase === "FT" ? 90 : f.minute;
  return (
    <div className="px-4 pb-4 sm:px-6" aria-label="Match timeline">
      <div className="relative h-7">
        <div className="absolute inset-x-0 top-3 h-1 rounded-full bg-faint" />
        <div className="absolute left-0 top-3 h-1 rounded-full bg-line" style={{ width: pos(elapsed) }} />
        <div className="absolute top-1.5 h-4 w-px bg-line" style={{ left: "50%" }} title="Half-time" />
        {windows
          .filter((w) => w.status === "settled" && w.winningSide === 1 && w.window)
          .map((w) => (
            <div key={w.address} className="absolute top-3 h-1 rounded-full bg-proof/40" style={{ left: pos(w.window!.start), width: `calc(${pos(w.window!.end)} - ${pos(w.window!.start)})` }} />
          ))}
        {current?.window && (
          <div
            key={current.address + current.status}
            className={`flip-in absolute top-2 h-3 rounded-full ${current.status === "suspended" ? "bg-card" : "bg-flare"}`}
            style={{ left: pos(current.window.start), width: `calc(${pos(Math.min(current.window.end, 90))} - ${pos(current.window.start)})` }}
            title={`Goal window ${windowRange(current)}`}
          />
        )}
        {f.goals.map((g, i) => (
          <div key={i} className="absolute top-0" style={{ left: pos(g.minute) }}>
            <div className="-ml-[7px] grid h-[14px] w-[14px] place-items-center rounded-full border-2 border-stand bg-chalk" title={`${g.display} ${g.player ?? ""}`} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted num">
        <span>0&apos;</span>
        <span>45&apos;</span>
        <span>90&apos;</span>
      </div>
      {f.goals.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {f.goals.map((g, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <Crest src={g.side === "home" ? f.home.logo : f.away.logo} alt={g.side} size={14} />
              <span className="num text-chalk">{g.display}</span>
              {g.player}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The in-play goal window: open → suspended (on a goal) → the next window opens. */
function GoalWindow({ f }: { f: FixtureView }) {
  const { current, windows } = marketsOf(f);
  const live = f.phase === "1H" || f.phase === "2H";
  const settled = windows.filter((w) => w.status === "settled").slice(-6);
  let body: React.ReactNode;
  if (current?.status === "suspended") {
    const lastGoal = f.goals[f.goals.length - 1];
    body = (
      <div key={`s-${current.address}`} className="flip-in rounded-m bg-card p-4 text-night">
        <div className="flex items-center gap-2">
          <LogoBall state="suspended" size={22} />
          <span className="font-display text-h">Suspended</span>
        </div>
        <p className="mt-1 text-sm font-medium">
          {lastGoal ? `Goal: ${lastGoal.side === "home" ? f.home.short : f.away.short} ${lastGoal.display}. ` : ""}
          Trading is paused on-chain while the market reprices. The next window opens in a moment.
        </p>
      </div>
    );
  } else if (current?.status === "open") {
    body = (
      <div key={`o-${current.address}`} className="flip-in rounded-m bg-night/40 p-4 ring-1 ring-flare/50">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-display text-title">Goal {windowRange(current)}?</h3>
          <span className="text-xs text-muted">5 s in-play delay</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <OddsButton fixture={f} market={current} side="yes" />
          <OddsButton fixture={f} market={current} side="no" />
        </div>
      </div>
    );
  } else if (live) {
    body = <p className="rounded-m bg-night/40 p-4 text-sm text-muted">The next goal window opens shortly.</p>;
  } else if (f.phase === "HT") {
    body = <p className="rounded-m bg-night/40 p-4 text-sm text-muted">Half-time. Goal windows reopen when the second half kicks off.</p>;
  } else if (f.phase === "pre") {
    body = <p className="rounded-m bg-night/40 p-4 text-sm text-muted">In play from kick-off: rolling 10-minute goal windows that suspend on every goal.</p>;
  } else {
    body = null;
  }
  if (!body && settled.length === 0) return null;
  return (
    <section aria-labelledby="gw" className="rounded-l bg-stand p-4 sm:p-5">
      <h2 id="gw" className="mb-3 flex items-center gap-2 font-display text-lead">
        {live && <LiveDot />} In play
      </h2>
      {body}
      {settled.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Earlier windows">
          {settled.map((w) => (
            <li key={w.address} className={`rounded-full px-2.5 py-1 text-xs num ${w.winningSide === 1 ? "bg-proof/15 text-proof" : "bg-faint text-muted"}`}>
              {windowRange(w)} {w.winningSide === 1 ? "goal" : "no goal"}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Period name for US sports: Q2, H1, P3, OT. */
function periodName(f: FixtureView, p: number): string {
  const regs = f.sport === "hockey" ? 3 : f.league === "cbb" ? 2 : 4;
  if (p > regs) return "OT";
  return `${f.sport === "hockey" ? "P" : f.league === "cbb" ? "H" : "Q"}${p}`;
}

/** In-play "To win" (US sports): live odds that suspend on-chain on every score, then reopen. */
function LiveWinner({ f }: { f: FixtureView }) {
  const fmt = usePriceFormat();
  const { segments, liveWin } = marketsOf(f);
  const live = f.phase === "live";
  const onScore = f.sport !== "basketball";
  const history = segments.filter((m) => m.live).slice(-6);
  let body: React.ReactNode;
  if (liveWin?.status === "suspended") {
    const at = liveWin.live;
    const dh = at ? f.score.home - at.home : 0;
    const da = at ? f.score.away - at.away : 0;
    const what =
      dh > 0 || da > 0
        ? `Score: ${dh >= da ? f.home.short : f.away.short} (${f.score.home}–${f.score.away}). `
        : f.inBreak
          ? `End of ${periodName(f, f.period ?? 1)}. `
          : f.phase === "FT"
            ? "Full time. "
            : "";
    body = (
      <div key={`s-${liveWin.address}`} className="flip-in rounded-m bg-card p-4 text-night">
        <div className="flex items-center gap-2">
          <LogoBall state="suspended" size={22} />
          <span className="font-display text-h">Suspended</span>
        </div>
        <p className="mt-1 text-sm font-medium">{what}Trading is paused on-chain while the market reprices. New odds in a moment.</p>
      </div>
    );
  } else if (liveWin?.status === "open") {
    body = (
      <div key={`o-${liveWin.address}`} className="flip-in rounded-m bg-night/40 p-4 ring-1 ring-flare/50">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-display text-title">To win</h3>
          <span className="text-xs text-muted">5 s in-play delay</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <OddsButton fixture={f} market={liveWin} side="yes" label={f.home.short} />
          <OddsButton fixture={f} market={liveWin} side="no" label={f.away.short} />
        </div>
        <p className="mt-2 text-xs text-muted">
          Odds follow the live market and {onScore ? "suspend on every score" : "suspend at the end of every quarter"}.{f.sport === "football" ? " A tie settles for " + f.away.short + "." : ""}
        </p>
      </div>
    );
  } else if (live) {
    body = (
      <p className="rounded-m bg-night/40 p-4 text-sm text-muted">
        {liveNearCertain(f)
          ? "No live odds: the result is close to certain. The house only prices outcomes between 4% and 96%."
          : f.inBreak
            ? "Between periods. Live odds reopen at the restart."
            : "Live odds are on their way."}
      </p>
    );
  } else if (f.phase === "pre") {
    body = (
      <p className="rounded-m bg-night/40 p-4 text-sm text-muted">
        In play from the start: live To win odds that {onScore ? "suspend on-chain on every score" : "follow every basket and suspend at each break"}, then reopen at the new price.
      </p>
    );
  } else body = null;
  if (!body && history.length === 0) return null;
  return (
    <section aria-labelledby="lw" className="rounded-l bg-stand p-4 sm:p-5">
      <h2 id="lw" className="mb-3 flex items-center gap-2 font-display text-lead">
        {live && <LiveDot />} In play
      </h2>
      {body}
      {history.length > 0 && (
        <ol className="mt-3 flex flex-wrap gap-1.5" aria-label="Opening odds of each in-play market">
          {history.map((m) => {
            const fav = m.seedPrice >= 0.5;
            const odds = decimalOdds(fav ? m.seedPrice : 1 - m.seedPrice);
            const won = m.status === "settled";
            return (
              <li key={m.address} className={`rounded-full px-2.5 py-1 text-xs num ${m === liveWin ? "bg-faint text-chalk" : "bg-faint text-muted"}`} title={won ? "Settled" : m.status}>
                {m.live!.home}–{m.live!.away} {periodName(f, m.live!.period)} · {fav ? f.home.abbr : f.away.abbr} {fmtPrice(odds, fmt)}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function MarketBlock({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-l bg-stand p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-lead">{title}</h2>
        {note && <span className="text-right text-xs text-muted">{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** Is this US game in-play booked by the house (auto league, or someone opened betting)? */
function liveBooked(f: FixtureView): boolean {
  return !!leagueByCode(f.league)?.liveAuto || f.markets.length > 0;
}

function closedNote(f: FixtureView, ms: (MarketView | undefined)[]): string | undefined {
  const present = ms.filter(Boolean) as MarketView[];
  if (present.length === 0) return f.phase === "pre" ? "Opens 48 hours before kick-off" : undefined;
  if (present.every((m) => m.status === "settled")) return "Settled";
  if (f.phase !== "pre") return "Closed at kick-off. Settles at full time";
  return "Prices lock when you back it";
}

export function MatchCentre({ fixtureId }: { fixtureId?: string }) {
  const { state } = useApp();
  if (!state) return <div className="h-72 animate-pulse rounded-l bg-stand motion-reduce:animate-none" />;
  // default to something you can back: live with markets, then upcoming with open prices
  const open = (x: FixtureView) => x.markets.some((m) => m.status === "open");
  const f =
    state.fixtures.find((x) => x.id === fixtureId) ??
    state.fixtures.find((x) => isLive(x) && open(x)) ??
    state.fixtures.find((x) => x.phase === "pre" && open(x)) ??
    state.fixtures.find((x) => isLive(x) && x.markets.length > 0) ??
    state.fixtures.find(isLive) ??
    state.fixtures[0];
  if (!f) return <p className="text-muted">No fixtures right now.</p>;
  const { home, draw, away, ou, tot } = marketsOf(f);
  const lg = leagueByCode(f.league);
  const noMarkets = f.markets.length === 0;
  if (twoWay(f)) {
    return (
      <article className="space-y-3" aria-label={`${f.home.name} v ${f.away.name}`}>
        <Scoreboard f={f} />
        {(liveBooked(f) || marketsOf(f).segments.length > 0) && <LiveWinner f={f} />}
        {noMarkets && f.phase === "pre" ? (
          <OpenBetting f={f} />
        ) : noMarkets ? (
          liveBooked(f) ? null : <OpenBetting f={f} />
        ) : !home && !away && !tot ? null : (
          <>
            <MarketBlock title="Moneyline" note={closedNote(f, [home, away])}>
              <div className="grid grid-cols-2 gap-2">
                <OddsButton fixture={f} market={home} side="yes" label={f.home.short} />
                <OddsButton fixture={f} market={away} side="yes" label={f.away.short} />
              </div>
            </MarketBlock>
            <MarketBlock title={`Total ${lg?.pointsWord ?? "points"}`} note={closedNote(f, [tot])}>
              <div className="grid grid-cols-2 gap-2">
                <OddsButton fixture={f} market={tot} side="yes" label={tot ? `Over ${tot.label}` : "Over"} />
                <OddsButton fixture={f} market={tot} side="no" label={tot ? `Under ${tot.label}` : "Under"} />
              </div>
            </MarketBlock>
          </>
        )}
        <MatchData f={f} />
        <OnChainNote f={f} />
      </article>
    );
  }
  return (
    <article className="space-y-3" aria-label={`${f.home.name} v ${f.away.name}`}>
      <Scoreboard f={f} />
      {lg?.auto ? <GoalWindow f={f} /> : null}
      {noMarkets && !lg?.auto ? <OpenBetting f={f} /> : null}
      {/* replays have no pre-match markets: don't show empty result / total blocks */}
      {!(noMarkets && !lg?.auto) && !(f.replay && !home && !draw && !away && !ou) && (
      <>
      <MarketBlock title="Match result" note={closedNote(f, [home, draw, away])}>
        <div className="grid grid-cols-3 gap-2">
          <OddsButton fixture={f} market={home} side="yes" label={f.home.short} />
          <OddsButton fixture={f} market={draw} side="yes" label="Draw" />
          <OddsButton fixture={f} market={away} side="yes" label={f.away.short} />
        </div>
      </MarketBlock>
      <MarketBlock title="Total goals" note={closedNote(f, [ou])}>
        <div className="grid grid-cols-2 gap-2">
          <OddsButton fixture={f} market={ou} side="yes" label="Over 2.5" />
          <OddsButton fixture={f} market={ou} side="no" label="Under 2.5" />
        </div>
      </MarketBlock>
      </>
      )}
      <MatchData f={f} />
      <OnChainNote f={f} />
    </article>
  );
}

function OnChainNote({ f }: { f: FixtureView }) {
  if (f.markets.length === 0) return null;
  return (
    <p className="px-1 text-xs text-muted">
      Every price is a PREDICT pm-AMM market on Solana devnet, created and backed by the community pool.{" "}
      <a className="underline decoration-line underline-offset-2 hover:text-chalk" href={`https://solscan.io/account/${f.markets[0].address}?cluster=devnet`} target="_blank" rel="noreferrer">
        See it on-chain
      </a>
    </p>
  );
}

/** Leagues without automatic markets: anyone can open markets on a fixture (budgeted by the house). */
function OpenBetting({ f }: { f: FixtureView }) {
  const { openBetting, opening, state } = useApp();
  const now = state?.serverTime ?? 0;
  const ko = new Date(f.kickoff).getTime() / 1000;
  const opensAt = prematchOpensAt(f.kickoff);
  let body: React.ReactNode;
  if (f.phase !== "pre") body = <p className="text-sm text-muted">{f.phase === "FT" ? "There were no markets on this match." : "No markets on this match. Live scores keep updating here."}</p>;
  else if (now < opensAt)
    body = <p className="text-sm text-muted">Markets can open from {new Date(opensAt * 1000).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}, 48 hours before the start.</p>;
  else if (ko - now < 30 * 60) body = <p className="text-sm text-muted">Too close to the start to open markets.</p>;
  else
    body = (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-muted">
          No markets on this match yet. Open them and the house creates them on-chain, priced from Polymarket, for everyone.
        </p>
        <button onClick={() => openBetting(f.id)} disabled={opening === f.id} className="h-11 rounded-m bg-flare px-5 font-semibold text-night disabled:opacity-60">
          {opening === f.id ? "Opening markets" : "Open markets"}
        </button>
      </div>
    );
  return (
    <section className="rounded-l bg-stand p-4 sm:p-5">
      <h2 className="mb-2 font-display text-lead">Markets</h2>
      {body}
    </section>
  );
}
