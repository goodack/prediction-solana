"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogoBall, type BallState } from "../primitives";
import { GOALS, rangeLabel, windowOdds, type SimState } from "./sim";

export function ballFor(s: SimState): BallState {
  return s.phase === "suspended" ? "suspended" : s.phase === "ft" ? "settled" : "live";
}

const WORD: Record<SimState["phase"], { text: string; cls: string }> = {
  open: { text: "open.", cls: "text-chalk" },
  suspended: { text: "paused.", cls: "text-card" },
  ft: { text: "settled.", cls: "text-proof" },
};

export function Hero({ s, paused, onPause }: { s: SimState; paused: boolean; onPause: () => void }) {
  const word = WORD[s.phase];
  return (
    <section className="relative isolate" aria-labelledby="hero-title">
      <PitchLines />
      <div className="mx-auto grid max-w-[1400px] gap-10 px-5 pt-28 pb-14 sm:px-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-end lg:gap-14 lg:pt-36 lg:pb-20">
        <div>
          <h1 id="hero-title" className="l-hero-type" aria-label="The house is open.">
            <span className="l-mask" aria-hidden>
              <span className="l-rise" style={{ ["--d" as string]: "80ms" }}>
                The house
              </span>
            </span>
            <span className="l-mask" aria-hidden>
              <span className="l-rise" style={{ ["--d" as string]: "200ms" }}>
                is{" "}
                <span key={s.phase} className={`l-flap ${word.cls}`}>
                  {word.text}
                </span>
              </span>
            </span>
          </h1>
          <p className="l-enter mt-8 max-w-[34rem] text-lead leading-relaxed text-chalk/90" style={{ ["--d" as string]: "420ms" }}>
            Prediction markets for matchday, on Solana. Back the next goal while you watch, lock in Saturday&apos;s acca on Friday, or own a share of the house
            that takes the other side.
          </p>
          <div className="l-enter mt-8 flex flex-wrap items-center gap-3" style={{ ["--d" as string]: "500ms" }}>
            <Link
              href="/play"
              className="inline-flex h-13 items-center rounded-m bg-flare px-6 text-lead font-semibold text-night transition-transform duration-150 ease-[var(--ease-sig)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]"
            >
              Try it now
            </Link>
            <a
              href="#demo"
              className="inline-flex h-13 items-center gap-2 rounded-m px-5 text-lead font-medium text-chalk ring-1 ring-line transition-colors duration-150 hover:bg-faint"
            >
              <PlayGlyph /> Watch it work <span className="text-muted num">0:47</span>
            </a>
          </div>
          <p className="l-enter mt-5 text-sm text-muted" style={{ ["--d" as string]: "560ms" }}>
            Test money on Solana devnet. No sign-up, no wallet, no gas to pay.
          </p>
        </div>

        <div className="l-card-in" style={{ ["--d" as string]: "520ms" }}>
          <SimCard s={s} paused={paused} onPause={onPause} />
        </div>
      </div>
    </section>
  );
}

function PlayGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="9" cy="9" r="8.25" fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="1.5" />
      <path d="M7.2 5.8v6.4L12.3 9z" fill="currentColor" />
    </svg>
  );
}

/** Halfway line + centre circle in chalk, barely there: the ground the page stands on. */
function PitchLines() {
  return (
    <svg className="l-pitch pointer-events-none absolute inset-0 -z-10 h-full w-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 1440 900" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <line x1="1010" y1="0" x2="1010" y2="900" />
        <circle cx="1010" cy="470" r="190" />
        <circle cx="1010" cy="470" r="5" fill="currentColor" />
        <rect x="1300" y="250" width="200" height="440" />
        <rect x="1380" y="360" width="120" height="220" />
      </g>
    </svg>
  );
}

function useTickDir(v: number) {
  const prev = useRef(v);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  useEffect(() => {
    if (Math.abs(v - prev.current) > 0.004) {
      setDir(v > prev.current ? "up" : "down");
      prev.current = v;
      const t = setTimeout(() => setDir(null), 650);
      return () => clearTimeout(t);
    }
  }, [v]);
  return dir;
}

function Price({ label, value }: { label: string; value: number }) {
  const dir = useTickDir(value);
  return (
    <div className="rounded-s bg-night/60 px-3 py-2.5 ring-1 ring-line">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 font-display text-title num">
        <span key={value.toFixed(2)} className={dir === "up" ? "tick-up" : dir === "down" ? "tick-down" : ""}>
          {value.toFixed(2)}
        </span>
      </div>
    </div>
  );
}

function SimCard({ s, paused, onPause }: { s: SimState; paused: boolean; onPause: () => void }) {
  const odds = windowOdds(s);
  const ft = s.phase === "ft";
  return (
    <figure className="relative overflow-hidden rounded-l bg-stand p-4 shadow-[0_30px_80px_-30px_rgb(0_0_0/0.8)] ring-1 ring-line sm:p-5" aria-label="Illustration of an in-play market on Accana">
      {s.phase === "suspended" && <div key={`f${s.flip}`} className="l-flash pointer-events-none absolute inset-0 bg-card" aria-hidden />}
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 text-muted">
          {!ft && <span className="live-dot inline-block h-2 w-2 rounded-full bg-flare" aria-hidden />}
          Premier League
        </span>
        <span className="font-semibold num">{ft ? "Full time" : `${s.minute}'`}</span>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <Team abbr="NEW" name="Newcastle" />
        <div className="font-display text-[3.6rem] leading-none num sm:text-[4.2rem]" aria-label={`Score ${s.home}–${s.away}`}>
          <span key={`h${s.home}`} className="l-digit">
            {s.home}
          </span>
          <span className="px-2 text-muted">–</span>
          <span key={`a${s.away}`} className="l-digit">
            {s.away}
          </span>
        </div>
        <Team abbr="MUN" name="Man United" end />
      </div>

      <MinuteTrack s={s} />

      <div className="mt-4 min-h-[150px]">
        {s.phase === "open" && (
          <div key={`o${s.flip}`} className="flip-in rounded-m bg-night/40 p-4 ring-1 ring-flare/50">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-display text-title">Goal {rangeLabel(s.win)}?</h3>
              <span className="text-xs text-muted">5 s in-play delay</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Price label="Yes" value={odds.yes} />
              <Price label="No" value={odds.no} />
            </div>
          </div>
        )}
        {s.phase === "suspended" && (
          <div key={`s${s.flip}`} className="flip-in rounded-m bg-card p-4 text-night">
            <div className="flex items-center gap-2">
              <LogoBall state="suspended" size={22} title="Suspended" />
              <span className="font-display text-h">Suspended</span>
            </div>
            <p className="mt-1 text-sm font-medium">
              Goal: {s.lastGoal?.side === "home" ? "Newcastle" : "Man United"} {s.home}–{s.away}. Trading is paused on-chain while the market reprices. The next window opens in a moment.
            </p>
          </div>
        )}
        {ft && (
          <div key={`t${s.flip}`} className="flip-in rounded-m bg-proof/12 p-4 ring-1 ring-proof/50">
            <div className="flex items-center gap-2">
              <LogoBall state="settled" size={22} title="Settled" />
              <span className="font-display text-h text-proof">Settled</span>
            </div>
            <p className="mt-1 text-sm text-chalk/90">Full time, {s.home}–{s.away}. Every window resolved on-chain; winnings are ready to collect.</p>
          </div>
        )}
      </div>

      <ul className="mt-3 flex min-h-7 flex-wrap gap-1.5" aria-label="Earlier windows">
        {s.settled.map((c) => (
          <li key={c.range} className={`l-slot rounded-full px-2.5 py-1 text-xs num ${c.goal ? "bg-proof/15 text-proof" : "bg-faint text-muted"}`}>
            {c.range} {c.goal ? "goal" : "no goal"}
          </li>
        ))}
      </ul>

      <figcaption className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-xs text-muted">
        <span>Illustration, sped up. The real markets are in the app.</span>
        <button
          type="button"
          onClick={onPause}
          className="rounded-s px-2.5 py-1.5 font-medium text-chalk ring-1 ring-line transition-colors duration-150 hover:bg-faint"
          aria-pressed={paused}
        >
          {paused ? "Play" : "Pause"}
        </button>
      </figcaption>
    </figure>
  );
}

function Team({ abbr, name, end }: { abbr: string; name: string; end?: boolean }) {
  return (
    <div className={`min-w-0 ${end ? "text-right" : ""}`}>
      <div className="font-display text-dm leading-none">{abbr}</div>
      <div className="mt-1 truncate text-xs text-muted">{name}</div>
    </div>
  );
}

function MinuteTrack({ s }: { s: SimState }) {
  const pct = (m: number) => `${(m / 90) * 100}%`;
  const goals = GOALS.map((g) => g.minute).filter((g) => g <= s.minute);
  return (
    <div className="relative mt-4 h-2 rounded-full bg-faint" aria-hidden>
      <div className="absolute inset-y-0 left-0 rounded-full bg-chalk/25 transition-[width] duration-500 ease-[var(--ease-sig)]" style={{ width: pct(s.minute) }} />
      {s.phase === "open" && (
        <div
          className="absolute -inset-y-1 rounded-[4px] ring-1 ring-flare transition-[left,width] duration-300 ease-[var(--ease-sig)]"
          style={{ left: pct(s.win.start), width: `${((s.win.end - s.win.start) / 90) * 100}%` }}
        />
      )}
      <div className="absolute inset-y-0 left-1/2 w-px bg-line" />
      {goals.map((g) => (
        <span key={g} className="pop absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-flare ring-2 ring-stand" style={{ left: pct(g) }} />
      ))}
    </div>
  );
}
