"use client";
import { useEffect, useState } from "react";
import { LogoBall } from "../primitives";
import { useActiveStep, useReducedMotion } from "./motion";

/** A real suspension from the live log: Spurs v Arsenal, Sun 6 Dec, Kudus 37'. */
const REAL = {
  sig: "4aimrV4rNW3woj1fzZJbfVVr2Ru6GfiUF3DtoQRG8m7Ho6jhdoBJ9HH1opRifEqMkcyXFtkwT8M3ZBirzSW8GeYd",
  gap: 76,
};
const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-6)}`;

const STEPS = [
  {
    title: "The goal goes in",
    body: "Accana's live loop reads the match feed every 3 seconds. The first change in the score is the trigger for everything that follows.",
  },
  {
    title: "Late picks wait 5 seconds",
    body: "Every in-play pick is held for 5 seconds, then the score and the price are checked again. If a goal went in during the wait, the pick isn't accepted. That's what stops someone at the ground beating the feed.",
  },
  {
    title: "The market is suspended on-chain",
    body: `The house withdraws all the liquidity from the market on Solana. With nothing to trade against, nobody can back it, in the app or straight on the AMM. On this goal the suspension landed ${REAL.gap} seconds after ESPN logged the play, almost all of it the free feed's own delay. On replays, where the feed isn't the bottleneck, the median is 3 seconds.`,
  },
  {
    title: "The next market opens at the new price",
    body: "After a short cool-down a fresh goal window opens, priced for the new score. You can back it straight away.",
  },
  {
    title: "It settles itself",
    body: "When the window closes, the market resolves on-chain and winnings are ready to collect in My picks. No claim to make, no trader to wait for.",
  },
];

export function GoalStory() {
  const { refs, active } = useActiveStep(STEPS.length);
  return (
    <section id="how" aria-labelledby="how-title" className="relative border-t border-line">
      <div className="mx-auto max-w-[1400px] px-5 pt-24 sm:px-8 lg:pt-32">
        <h2 id="how-title" className="font-display text-[clamp(2.6rem,6vw,5.2rem)] leading-[0.9]">
          What happens when
          <br />a goal goes in
        </h2>
        <p className="mt-5 max-w-[38rem] text-lead leading-relaxed text-chalk/80">
          This is the moment a sports market lives or dies on. Someone watching at the ground knows before the feed does. Here is a real goal from Spurs v Arsenal on Sunday, step by
          step.
        </p>
      </div>

      <div className="mx-auto grid max-w-[1400px] gap-x-16 px-5 sm:px-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]">
        {/* Stage: sticky, changes with the step in view */}
        <div className="sticky top-16 z-10 -mx-5 bg-night/95 px-5 pt-4 pb-3 sm:-mx-8 sm:px-8 lg:order-2 lg:top-28 lg:mx-0 lg:h-fit lg:bg-transparent lg:px-0 lg:pt-16">
          <Stage step={active} />
          <ol className="mt-3 flex gap-1.5 lg:hidden" aria-hidden>
            {STEPS.map((_, i) => (
              <li key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i <= active ? "bg-flare" : "bg-faint"}`} />
            ))}
          </ol>
        </div>

        <ol className="relative lg:order-1">
          {STEPS.map((st, i) => (
            <li
              key={st.title}
              data-step={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              className="flex min-h-[62vh] items-center py-10 lg:min-h-[78vh]"
            >
              <div className={`transition-opacity duration-300 ease-[var(--ease-sig)] ${i === active ? "opacity-100" : "opacity-35"}`}>
                <div className="font-display text-dm text-flare num" aria-hidden>
                  {i + 1}
                </div>
                <h3 className="mt-2 font-display text-[clamp(2rem,3.6vw,3rem)] leading-[0.95]">
                  {st.title.split(/(on-chain)/).map((part, k) =>
                    part === "on-chain" ? (
                      <span key={k} className="whitespace-nowrap">
                        {part}
                      </span>
                    ) : (
                      part
                    ),
                  )}
                </h3>
                <p className="mt-4 max-w-[32rem] text-lead leading-relaxed text-chalk/80">{st.body}</p>
                {i === 2 && (
                  <a
                    href={`https://solscan.io/tx/${REAL.sig}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-5 inline-flex items-center gap-2 rounded-s bg-stand px-3 py-2 text-sm ring-1 ring-line transition-colors duration-150 hover:ring-chalk/40"
                  >
                    <span className="text-muted">Suspension transaction</span>
                    <span className="font-semibold num">{short(REAL.sig)}</span>
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Stage({ step }: { step: number }) {
  const goal = step >= 0;
  const minute = step >= 4 ? "40'" : goal ? "37'" : "36'";
  return (
    <div className="rounded-l bg-stand p-4 ring-1 ring-line sm:p-5" aria-live="polite">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted">Premier League</span>
        <span className="font-semibold num">{minute}</span>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="font-display text-dm leading-none">TOT</span>
        <span className="font-display text-[3.2rem] leading-none num sm:text-[3.8rem]">
          <span key={goal ? "g" : "n"} className="l-digit inline-block">
            {goal ? 1 : 0}
          </span>
          <span className="px-2 text-muted">–</span>0
        </span>
        <span className="font-display text-dm leading-none">ARS</span>
      </div>

      {/* Feed line */}
      <div className="mt-3 flex items-center gap-2 rounded-s bg-night/50 px-3 py-2 text-sm">
        <span className={`h-2 w-2 shrink-0 rounded-full ${goal ? "bg-flare" : "bg-chalk/30"}`} aria-hidden />
        <span className="text-muted">Match feed</span>
        {goal ? (
          <span key="g" className="l-slot truncate font-medium">
            Goal 37&apos;, Mohammed Kudus. Spurs 1–0
          </span>
        ) : (
          <span className="truncate text-muted">Spurs 0–0 Arsenal</span>
        )}
      </div>

      {/* Market panel */}
      <div className="mt-3 min-h-[156px] sm:min-h-[164px]">
        {step <= 1 && (
          <div key="open-a" className="flip-in rounded-m bg-night/40 p-4 ring-1 ring-flare/50">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-display text-title">Goal 30&apos;–40&apos;?</span>
              <span className="text-xs text-muted">5 s in-play delay</span>
            </div>
            {step === 1 ? <DelayedPick /> : <Prices yes="4.60" no="1.24" />}
          </div>
        )}
        {step === 2 && (
          <div key="susp" className="flip-in rounded-m bg-card p-4 text-night">
            <div className="flex items-center gap-2">
              <LogoBall state="suspended" size={22} title="Suspended" />
              <span className="font-display text-h">Suspended</span>
            </div>
            <p className="mt-1 text-sm font-medium">Goal: Spurs 1–0. Trading is paused on-chain while the market reprices.</p>
            <div className="mt-3 text-xs font-medium">Liquidity in the market</div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-night/15">
              <div className="l-drain h-full rounded-full bg-night" />
            </div>
          </div>
        )}
        {step === 3 && (
          <div key="open-b" className="flip-in rounded-m bg-night/40 p-4 ring-1 ring-flare/50">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-display text-title">Goal 38&apos;–45&apos;+?</span>
              <span className="text-xs text-muted">5 s in-play delay</span>
            </div>
            <Prices yes="3.70" no="1.33" />
          </div>
        )}
        {step >= 4 && (
          <div key="settled" className="flip-in settle rounded-m p-4 ring-1 ring-proof/50">
            <div className="flex items-center gap-2">
              <LogoBall state="settled" size={22} title="Settled" />
              <span className="font-display text-h text-proof">Won</span>
            </div>
            <p className="mt-1 text-sm text-chalk/90">Your pick from the 32nd minute: goal 30&apos;–40&apos;, Yes at 3.40, 5 mUSDC.</p>
            <p className="pop mt-2 inline-block font-display text-title text-proof num">17.00 to collect</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Prices({ yes, no }: { yes: string; no: string }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      {[
        ["Yes", yes],
        ["No", no],
      ].map(([l, v]) => (
        <div key={l} className="rounded-s bg-night/60 px-3 py-2 ring-1 ring-line">
          <div className="text-xs text-muted">{l}</div>
          <div className="font-display text-title num">{v}</div>
        </div>
      ))}
    </div>
  );
}

/** The 5-second hold, as a clock that runs out and then refuses the pick. */
function DelayedPick() {
  const reduced = useReducedMotion();
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), reduced ? 0 : 5000);
    return () => clearTimeout(t);
  }, [reduced]);
  const r = 15;
  const len = 2 * Math.PI * r;
  return (
    <div className="mt-3 flex items-center gap-3 rounded-s bg-night/60 px-3 py-2.5 ring-1 ring-line">
      <svg width="40" height="40" viewBox="0 0 40 40" className="shrink-0 -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeOpacity=".15" strokeWidth="3" />
        {!done && (
          <circle
            cx="20"
            cy="20"
            r={r}
            fill="none"
            stroke="var(--color-flare)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={len}
            className="l-ring"
            style={{ ["--len" as string]: `${len}`, animationDuration: "5000ms" }}
          />
        )}
      </svg>
      <div className="min-w-0 text-sm">
        <div className="font-medium">Yes at 4.60, 5 mUSDC</div>
        {done ? (
          <div key="no" className="l-slot text-chalk">Not accepted: a goal was scored during the in-play delay.</div>
        ) : (
          <div className="text-muted">Held for 5 seconds, then checked again…</div>
        )}
      </div>
    </div>
  );
}
