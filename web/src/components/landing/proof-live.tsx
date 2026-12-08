"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCountUp, useInView } from "./motion";

interface Row {
  market: string;
  match: string;
  league: string;
  replay: boolean;
  kind: "score" | "period-end" | "full-time";
  trigger: string;
  scoreBefore: string;
  scoreAfter: string;
  suspendSig: string;
  gapSecs: number;
  betsInGap: number;
  suspendTs: number;
}
interface Gap {
  count: number;
  median: number | null;
  betsInGap: number;
}
interface Proof {
  rows: Row[];
  live: Gap;
  replay: Gap;
  marketsChecked: number;
  betsChecked: number;
}

/** Snapshot from /api/proof on Mon 7 Dec, 23:30 CET, shown until the live log loads. */
const snap = (match: string, league: string, trigger: string, scoreBefore: string, scoreAfter: string, gapSecs: number, suspendSig: string): Row => ({
  market: suspendSig,
  match,
  league,
  replay: false,
  kind: "score",
  trigger,
  scoreBefore,
  scoreAfter,
  suspendSig,
  gapSecs,
  betsInGap: 0,
  suspendTs: 0,
});
const SNAPSHOT: Proof = {
  rows: [
    snap("Alavés v Espanyol", "lal", "Goal 76': Roberto Fernández", "1–1", "1–2", 70, "3NC2QpS16BZKnz2GJXcT97WXqACgMBXVEnZdka6wqB5XZZcy57PYdgtE8NCHHkfvEYqdjVvbseXGFpRZGhgXQqH"),
    snap("Spurs v Arsenal", "epl", "Goal 74': Gabriel Magalhães", "1–0", "1–1", 76, "4MaAna5foGY8WG7ixvuZ8WqTNas6uXfNSkkezdjEu7uX2BcwD8qC7QWkfTFy3hW5p3Keri5PW4u1uV2TzMSjPSnb"),
    snap("Spurs v Arsenal", "epl", "Goal 37': Mohammed Kudus", "0–0", "1–0", 76, "4aimrV4rNW3woj1fzZJbfVVr2Ru6GfiUF3DtoQRG8m7Ho6jhdoBJ9HH1opRifEqMkcyXFtkwT8M3ZBirzSW8GeYd"),
    snap("Everton v Fulham", "epl", "Goal 82': Kenny Tete", "2–1", "2–2", 73, "5QL2xaNTmdPnvkp4JYcwQ3dsMpaeJEPvUwJozYdmAD7sFFRqitB6u6f1WvZCoNBdY5jbrxDLCPBfgtTEtzAtwWTB"),
    snap("Brentford v Man City", "epl", "Goal 88': Igor Thiago", "0–1", "1–1", 84, "o2TJmtfmmL41mQXpMBVz3vNA2KPgR1ruRB2x17gGWDhSBPp2b4K2gk99i14PaduGuuVaXeHws5aZV2CrNyzH25h"),
    snap("Aston Villa v C Palace", "epl", "Goal 79': Alysson", "0–3", "1–3", 17, "s4Ptk7XG3ByEwQKn3AhGPkbu9AfrfzVaRgLRVQgbcNYUdmhYyxvb1s7L2rnqo7zifh1mnenRKTLzA211ExT6AMn"),
  ],
  live: { count: 63, median: 44, betsInGap: 0 },
  replay: { count: 27, median: 3, betsInGap: 0 },
  marketsChecked: 235,
  betsChecked: 111,
};

const LEAGUE: Record<string, string> = { nfl: "NFL", nba: "NBA", nhl: "NHL", cfb: "NCAAF", cbb: "NCAAB", epl: "Premier League", ucl: "Champions League", lal: "LaLiga", uel: "Europa League", sea: "Serie A", bun: "Bundesliga", fl1: "Ligue 1", mls: "MLS" };

const goals = (score: string) => score.split(/[–-]/).reduce((a, n) => a + (Number(n) || 0), 0);
/** Scores paused on-chain in the snapshot (the rest of the 90 pauses were ends of periods / full time). */
const SNAPSHOT_SCORES = 62;

/** "Goal 37': Mohammed Kudus" / "Goal: Mitchell Chaffee Goal Snap Shot" → "Mohammed Kudus scores, 1–0". */
function describe(r: Row): string {
  const goal = r.trigger.match(/^Goal[^:]*:\s*(.+)$/);
  if (goal) return `${goal[1].replace(/\s+Goal\b.*$/, "").trim()} scores, ${r.scoreAfter}`;
  return `${r.trigger}, ${r.scoreAfter}`;
}

export function ProofLive() {
  const [p, setP] = useState<Proof>(SNAPSHOT);
  const [live, setLive] = useState(false);
  const [ref, inView] = useInView<HTMLDivElement>();

  useEffect(() => {
    if (!inView) return;
    const ctl = new AbortController();
    fetch("/api/proof", { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Proof) => {
        if (d?.rows) {
          setP(d);
          setLive(true);
        }
      })
      .catch(() => {});
    return () => ctl.abort();
  }, [inView]);

  const scores = live ? p.rows.filter((r) => r.kind === "score").length : SNAPSHOT_SCORES;
  const inGap = p.live.betsInGap + p.replay.betsInGap;
  // scoring plays only (skips end-of-period closures and ESPN score corrections)
  const rows = p.rows.filter((r) => r.kind === "score" && goals(r.scoreAfter) > goals(r.scoreBefore)).slice(0, 3);

  const replayS = p.replay.median ?? 3;
  const liveS = p.live.median ?? 44;

  return (
    <section id="proof" aria-labelledby="proof-title" className="border-t border-line">
      <div ref={ref} className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8 lg:py-32">
        <div className="grid gap-6">
          <h2 id="proof-title" className="font-display text-[clamp(2.6rem,6vw,5.2rem)] leading-[0.9]">
            Paused on every score.
            <br />
            Check it yourself.
          </h2>
          <p className="max-w-[34rem] text-lead leading-relaxed text-chalk/80">
            Bookmakers pause on every score to stop &ldquo;courtsiding&rdquo;: people beating the market with a faster feed. Accana does the same on Solana, where anyone can check it.
          </p>
        </div>

        <GapFigure run={inView} replayS={replayS} liveS={liveS} scores={scores} inGap={inGap} live={live} />

        <div className="mt-14 overflow-hidden rounded-l bg-stand ring-1 ring-line">
          <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <span className="font-semibold">The latest pauses, from the real logs</span>
            <Link href="/proof" className="text-sm text-muted underline decoration-line underline-offset-4 hover:text-chalk">
              See every pause
            </Link>
          </div>
          {rows.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted sm:px-5">No scores in the last 4 days.</p>
          ) : (
            <ul>
              {rows.map((r, i) => (
                <li
                  key={r.suspendSig}
                  className="l-slot grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_auto_auto] sm:px-5"
                  style={{ animationDelay: `${i * 40}ms` }}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{r.match}</div>
                    <div className="truncate text-xs text-muted">
                      {LEAGUE[r.league] ?? r.league.toUpperCase()}
                      {r.replay ? ", replay" : ", live"}
                    </div>
                  </div>
                  <div className="order-3 min-w-0 truncate text-sm text-chalk/80 sm:order-none">{describe(r)}</div>
                  <div className="text-right text-sm num">
                    Paused <span className="font-semibold">{r.gapSecs} s</span> later
                  </div>
                  <a
                    href={`https://solscan.io/tx/${r.suspendSig}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    className="order-4 justify-self-end rounded-s px-2.5 py-1.5 text-sm text-muted ring-1 ring-line transition-colors duration-150 hover:text-chalk sm:order-none"
                    aria-label={`View the pause for ${r.match} on Solana`}
                  >
                    View on Solana
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-4 max-w-[52rem] text-sm text-muted">We also settled 30 test picks against ESPN&apos;s final scores, and every one paid out correctly.</p>
      </div>
    </section>
  );
}

const HATCH = { backgroundImage: "repeating-linear-gradient(-45deg, rgb(243 239 230 / 0.28) 0 2px, transparent 2px 7px)" };

/** The gap between a score and the market pausing, drawn to scale: the one picture this section needs. */
function GapFigure({ run, replayS, liveS, scores, inGap, live }: { run: boolean; replayS: number; liveS: number; scores: number; inGap: number; live: boolean }) {
  const max = Math.max(50, Math.ceil((liveS * 1.15) / 10) * 10);
  const pct = (sec: number) => `${(sec / max) * 100}%`;
  const ticks = Array.from({ length: max / 10 + 1 }, (_, i) => i * 10);
  const espnWait = Math.max(0, liveS - replayS);
  return (
    <figure className="mt-12 rounded-l bg-stand p-5 ring-1 ring-line sm:p-8">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <span className="font-display text-title">From a score to the market pausing</span>
        <span className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
          <span className={`h-2 w-2 rounded-full ${live ? "live-dot bg-flare" : "bg-chalk/30"}`} aria-hidden />
          {live ? "Median, last 4 days, live from the log" : "Median, last 4 days (snapshot)"}
        </span>
      </figcaption>

      <div className="mt-8 space-y-7">
        <GapRow run={run} label="Replays" sub="the score reaches us instantly" total={replayS} pct={pct} segments={[{ s: replayS, solid: true }]} delay={0} />
        <GapRow
          run={run}
          label="Live games"
          sub="the score reaches us through ESPN"
          total={liveS}
          pct={pct}
          segments={[
            { s: espnWait, solid: false },
            { s: replayS, solid: true },
          ]}
          delay={160}
        />
      </div>

      {/* axis */}
      <div className="mt-3 grid grid-cols-1 gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]" aria-hidden>
        <span className="hidden sm:block" />
        <div className="relative h-4 text-[11px] text-muted num">
          {ticks.map((t) => (
            <span key={t} className={`absolute whitespace-nowrap ${t % 20 ? "hidden sm:inline" : ""} ${t === 0 ? "" : t === max ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: pct(t) }}>
              {t} s
            </span>
          ))}
        </div>
      </div>

      {/* legend */}
      <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-chalk/80">
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-flare" aria-hidden /> Someone scores
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-6 rounded-[3px]" style={HATCH} aria-hidden /> Waiting for ESPN to report it
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-6 rounded-[3px] bg-chalk/70" aria-hidden /> Accana takes the money out of the market on Solana
        </li>
        <li className="flex items-center gap-2">
          <span className="h-4 w-1.5 rounded-full bg-card" aria-hidden /> Paused: nothing left to trade, then a fresh market opens at the new price
        </li>
      </ul>

      <div className="mt-8 grid gap-6 border-t border-line pt-6 md:grid-cols-[auto_auto_minmax(0,1fr)] md:gap-12">
        <Stat run={run} value={inGap} label="picks got in before the pause" tone="text-proof" />
        <Stat run={run} value={scores} label="scores paused on-chain, live and replays" />
        <aside className="flex gap-3 self-start text-sm" aria-label="About the score data">
          <svg width="18" height="18" viewBox="0 0 18 18" className="mt-0.5 shrink-0 text-muted" aria-hidden>
            <circle cx="9" cy="9" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M9 8v5M9 5.2v.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <p className="max-w-[30rem] text-chalk/75">
            <span className="font-semibold text-chalk">Score data: ESPN&apos;s free public feed.</span> It reports scores later than the paid commercial feeds bookmakers use, so
            live games include that wait. A commercial feed would cut it to seconds. The split on live games is estimated from replays.
          </p>
        </aside>
      </div>
    </figure>
  );
}

function GapRow({
  run,
  label,
  sub,
  total,
  pct,
  segments,
  delay,
}: {
  run: boolean;
  label: string;
  sub: string;
  total: number;
  pct: (s: number) => string;
  segments: { s: number; solid: boolean }[];
  delay: number;
}) {
  // the bar draws left to right; each segment starts when the one before it lands
  let acc = 0;
  const parts = segments.map((seg) => {
    const p = { ...seg, at: acc };
    acc += seg.s;
    return p;
  });
  const drawMs = (sec: number) => 250 + sec * 12;
  let t = delay;
  const timed = parts.map((p) => {
    const d = t;
    t += drawMs(p.s);
    return { ...p, d, ms: drawMs(p.s) };
  });
  return (
    <div className="grid grid-cols-1 items-center gap-x-4 gap-y-1 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="font-semibold">{label}</div>
        <div className="text-xs text-muted">{sub}</div>
      </div>
      <div className="relative h-12" role="img" aria-label={`${label}: paused ${total} seconds after the score`}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
        {run &&
          timed.map((p, i) => (
            <div
              key={i}
              className={`l-fill absolute top-1/2 h-4 -translate-y-1/2 ${p.solid ? "bg-chalk/70" : ""} ${i === 0 ? "rounded-l-[4px]" : ""} ${i === timed.length - 1 ? "rounded-r-[4px]" : ""}`}
              style={{ left: pct(p.at), width: pct(p.s), ...(p.solid ? {} : HATCH), ["--d" as string]: `${p.d}ms`, animationDuration: `${p.ms}ms`, animationTimingFunction: "linear" }}
            />
          ))}
        <span className="absolute top-1/2 left-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-flare ring-2 ring-stand" aria-hidden />
        {run && (
          <span className="absolute top-1/2 flex -translate-y-1/2 items-center gap-2" style={{ left: pct(total) }} aria-hidden>
            <span className="l-pop-in h-9 w-1.5 -translate-x-1/2 rounded-full bg-card" style={{ ["--d" as string]: `${t}ms` }} />
            <span className="l-pop-in text-lead font-semibold whitespace-nowrap num" style={{ ["--d" as string]: `${t + 60}ms` }}>
              {total} s
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

function Stat({ value, label, suffix = "", run, tone = "" }: { value: number; label: string; suffix?: string; run: boolean; tone?: string }) {
  const v = useCountUp(value, run);
  return (
    <p className="flex flex-col">
      <span className={`font-display text-[clamp(2.8rem,5vw,4.4rem)] leading-none num ${tone}`}>
        {Math.round(v)}
        {suffix}
      </span>
      <span className="mt-2 max-w-[13rem] text-sm text-muted">{label}</span>
    </p>
  );
}
