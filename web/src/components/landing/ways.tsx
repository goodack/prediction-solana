"use client";
import Link from "next/link";
import { useState } from "react";
import { useCountUp, useInView } from "./motion";

export function Ways() {
  return (
    <section aria-labelledby="ways-title" className="border-t border-line">
      <div className="mx-auto max-w-[1400px] px-5 pt-24 sm:px-8 lg:pt-32">
        <h2 id="ways-title" className="font-display text-[clamp(2.6rem,6vw,5.2rem)] leading-[0.9]">
          Three ways in
        </h2>
      </div>
      <InPlay />
      <Accas />
      <House />
    </section>
  );
}

function Row({ title, children, visual }: { title: string; children: React.ReactNode; visual: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1400px] gap-10 border-b border-line px-5 py-16 last:border-b-0 sm:px-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)] lg:gap-16 lg:py-24">
      <div>
        <h3 className="font-display text-[clamp(2rem,3.6vw,3rem)] leading-[0.95]">{title}</h3>
        <div className="mt-5 max-w-[32rem] space-y-4 text-lead leading-relaxed text-chalk/80">{children}</div>
      </div>
      <div>{visual}</div>
    </div>
  );
}

/* ---------- In play ---------- */

const WINDOWS = [
  { r: "0'–10'", goal: false },
  { r: "10'–20'", goal: false },
  { r: "20'–30'", goal: true },
  { r: "30'–40'", goal: false },
  { r: "40'–45'+", goal: false },
  { r: "45'–55'", goal: true },
  { r: "55'–65'", goal: false },
  { r: "65'–75'", goal: false },
  { r: "75'–85'", goal: true },
  { r: "85'–90'+", goal: false },
];

function InPlay() {
  const [ref, inView] = useInView<HTMLDivElement>();
  return (
    <Row
      title="Back what you're watching"
      visual={
        <div ref={ref} className="space-y-4">
          <figure className="rounded-l bg-stand p-4 ring-1 ring-line sm:p-5">
            <figcaption className="flex items-baseline justify-between text-sm">
              <span className="font-semibold">Football: a goal window every 10 minutes</span>
              <span className="text-muted">example</span>
            </figcaption>
            <ol className="mt-4 grid grid-cols-5 gap-1.5 sm:grid-cols-10" aria-label="Goal windows across a match">
              {WINDOWS.map((w, i) => (
                <li key={w.r} className="min-w-0">
                  <div className="h-10 overflow-hidden rounded-[6px] bg-faint">
                    {inView && (
                      <div
                        className={`l-fill h-full ${w.goal ? "bg-proof" : "bg-chalk/20"}`}
                        style={{ ["--d" as string]: `${i * 45}ms` }}
                        aria-hidden
                      />
                    )}
                  </div>
                  <div className="mt-1.5 truncate text-[11px] text-muted num">{w.r}</div>
                  <span className="sr-only">{w.goal ? "goal" : "no goal"}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-proof" aria-hidden /> Goal: Yes paid
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-chalk/20" aria-hidden /> No goal: No paid
              </span>
            </div>
          </figure>
          <blockquote className="rounded-l bg-stand p-4 ring-1 ring-line sm:p-5">
            <div className="text-sm text-muted">NFL, live, Sun 6 Dec</div>
            <p className="mt-1 font-display text-title leading-tight">Cardinals to win at 6.11, backed 20–28 down in the third quarter.</p>
            <p className="mt-2 flex items-center gap-2 text-sm">
              <span className="rounded-full bg-proof/15 px-2.5 py-0.5 font-medium text-proof">Won 39–38</span>
              <span className="text-muted">One of our own test picks, settled and collected on devnet.</span>
            </p>
          </blockquote>
        </div>
      }
    >
      <p>Football gets rolling 10-minute goal windows. NFL, NBA and NHL get live odds to win that follow the game and pause on every score.</p>
      <p>
        <Link href="/play" className="text-chalk underline decoration-flare underline-offset-4 hover:decoration-chalk">
          Try it now
        </Link>
        . If there&apos;s no live game, you&apos;ll see a replay, as if it were live.
      </p>
    </Row>
  );
}

/* ---------- Accas ---------- */

const LEGS = [
  { pick: "Liverpool", match: "Liverpool v Sunderland", odds: 1.45 },
  { pick: "Arsenal", match: "Arsenal v Brentford", odds: 1.62 },
  { pick: "Aston Villa", match: "Aston Villa v Leeds", odds: 2.05 },
  { pick: "Over 2.5 goals", match: "Chelsea v Everton", odds: 1.8 },
];
const FOLD = ["", "Single", "Double", "Treble", "4-fold"];
const COVER: Record<number, { name: string; bets: number }[]> = {
  3: [
    { name: "Trixie", bets: 4 },
    { name: "Patent", bets: 7 },
  ],
  4: [
    { name: "Yankee", bets: 11 },
    { name: "Lucky 15", bets: 15 },
  ],
};
const STAKE = 5;

function Accas() {
  const [on, setOn] = useState([true, true, true, false]);
  const [locked, setLocked] = useState<number | null>(null);
  const picks = LEGS.filter((_, i) => on[i]);
  const n = picks.length;
  const odds = picks.reduce((a, l) => a * l.odds, 1);
  const shownOdds = useCountUp(n >= 2 ? odds : 0, true, 450);
  const returns = useCountUp(n >= 2 ? odds * STAKE : 0, true, 450);

  const toggle = (i: number) => {
    setOn((o) => o.map((v, j) => (j === i ? !v : v)));
    setLocked(null);
  };

  return (
    <Row
      title="Build Saturday's acca on Friday"
      visual={
        <div className="rounded-l bg-stand p-4 ring-1 ring-line sm:p-5">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold">Slip</span>
            <span className="text-muted">example, tap to change</span>
          </div>
          <ul className="mt-3 space-y-1.5">
            {LEGS.map((l, i) => (
              <li key={l.pick}>
                <button
                  type="button"
                  onClick={() => toggle(i)}
                  aria-pressed={on[i]}
                  className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-s px-3 py-2 text-left ring-1 transition-[background-color,box-shadow] duration-150 ${
                    on[i] ? "bg-flare/10 ring-flare/60" : "bg-night/40 ring-line hover:ring-chalk/30"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{l.pick}</span>
                    <span className="block truncate text-xs text-muted">{l.match}</span>
                  </span>
                  <span className={`font-display text-title num ${on[i] ? "text-chalk" : "text-muted"}`}>{l.odds.toFixed(2)}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-4 rounded-m bg-night/50 p-4">
            {n >= 2 ? (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <span key={n} className="l-slot font-display text-title">
                    {FOLD[n]}
                  </span>
                  <span className="font-display text-h num">{shownOdds.toFixed(2)}</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between text-sm">
                  <span className="text-muted">{STAKE} mUSDC returns</span>
                  <span className="font-semibold num">{returns.toFixed(2)}</span>
                </div>
                <div className="mt-3 min-h-6 text-sm text-muted">
                  {COVER[n] ? (
                    <span key={n} className="l-slot block">
                      Full cover: {COVER[n].map((c) => `${c.name} (${c.bets} lines)`).join(" or ")}
                    </span>
                  ) : (
                    <span className="block">Add a third pick for full cover.</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setLocked(odds)}
                  className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-m bg-flare font-semibold text-night transition-transform duration-150 active:scale-[0.98]"
                >
                  <LockGlyph closed={locked != null} />
                  {locked != null ? `Odds locked at ${locked.toFixed(2)}` : "Back it"}
                </button>
              </>
            ) : (
              <p className="text-sm text-muted">Pick two or more matches and the multiples appear.</p>
            )}
          </div>
        </div>
      }
    >
      <p>Markets open 48 hours before kick-off. Your acca odds are locked the moment you back it and don&apos;t move after that.</p>
      <p>The slip does the sums for you. Doubles, Trebles and full cover like a Yankee or Lucky 15 appear on their own, so you can still win if a leg loses, and the returns are always shown.</p>
    </Row>
  );
}

function LockGlyph({ closed }: { closed: boolean }) {
  return (
    <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden>
      <rect x="1.5" y="8" width="13" height="9" rx="2" fill="currentColor" />
      <path key={closed ? "c" : "o"} className={closed ? "l-lock" : ""} d={closed ? "M4.5 8V5.5a3.5 3.5 0 0 1 7 0V8" : "M4.5 8V5.5a3.5 3.5 0 0 1 6.6-1.6"} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/* ---------- Own the house ---------- */

function House() {
  const [ref, inView] = useInView<HTMLDivElement>();
  const split = [
    { pct: 80, label: "Share holders", note: "the share price rises", cls: "bg-proof" },
    { pct: 10, label: "First-loss reserve", note: "takes losses first", cls: "bg-chalk/60" },
    { pct: 10, label: "Protocol", note: "only above its previous high", cls: "bg-chalk/25" },
  ];
  return (
    <Row
      title="Own the house"
      visual={
        <div ref={ref} className="rounded-l bg-stand p-4 ring-1 ring-line sm:p-5">
          <div className="text-sm font-semibold">Where the house&apos;s profit goes, every day at 06:00 CET</div>
          <div className="mt-4 flex h-14 gap-1 overflow-hidden rounded-m" aria-hidden>
            {split.map((s, i) => (
              <div key={s.label} className="h-full" style={{ width: `${s.pct}%` }}>
                {inView && <div className={`l-fill h-full ${s.cls}`} style={{ ["--d" as string]: `${i * 120}ms` }} />}
              </div>
            ))}
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3">
            {split.map((s) => (
              <div key={s.label}>
                <dt className="text-xs text-muted">{s.label}</dt>
                <dd className="font-display text-h num">{s.pct}%</dd>
                <dd className="text-xs text-muted">{s.note}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 border-t border-line pt-4 text-sm text-chalk/80">
            First daily epoch, 4 Dec: the house was down 55.93 test mUSDC. The reserve took it, and the share price held at 1.0000.
          </p>
        </div>
      }
    >
      <p>The house is a community pool, not a company. Deposit test USDC and you get shares. When the house wins, the share price rises.</p>
      <p>Deposits and withdrawals queue until the day&apos;s results are in, so nobody can jump in ahead of a known win or out ahead of a known loss.</p>
    </Row>
  );
}
