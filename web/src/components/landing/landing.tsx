"use client";
import Image from "next/image";
import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import { LogoBall } from "../primitives";
import { GoalStory } from "./goal-story";
import { ballFor, Hero } from "./hero";
import { useInView, useReducedMotion } from "./motion";
import { ProofLive } from "./proof-live";
import { Screens } from "./screens";
import { useMatchSim } from "./sim";
import { Ways } from "./ways";

const ACCANA_PROGRAM = "Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R";
const PMAMM_PROGRAM = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";

const LANDING_ANCHORS = new Set(["top", "main", "how", "proof", "built", "demo", "founder"]);

export function Landing() {
  const [userPaused, setUserPaused] = useState(false);
  const [heroRef, heroInView] = useInView<HTMLDivElement>({ once: false, margin: "0px" });
  const s = useMatchSim(userPaused || !heroInView);
  const [scrolled, setScrolled] = useState(false);

  // The app used to live at /: forward old deep links (/#<match>) to the app
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (h && !LANDING_ANCHORS.has(h)) window.location.replace(`/play#${h}`);
  }, []);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <div className="l-page">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-s focus:bg-chalk focus:px-3 focus:py-2 focus:text-night">
        Skip to content
      </a>
      <header className={`l-nav fixed inset-x-0 top-0 z-40 border-b ${scrolled ? "border-line bg-night/92 backdrop-blur" : "border-transparent"}`}>
        <nav className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-5 sm:px-8" aria-label="Main">
          <a href="#top" className="l-enter flex items-center gap-2.5" aria-label="Accana, back to top">
            <LogoBall state={heroInView ? ballFor(s) : "live"} size={30} title="Accana" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/accana-wordmark.svg" alt="" width={96} height={28} className="h-6 w-auto" />
          </a>
          <div className="l-enter flex items-center gap-1 sm:gap-2" style={{ ["--d" as string]: "60ms" }}>
            <a href="#how" className="hidden rounded-s px-3 py-2 text-sm text-chalk/80 transition-colors duration-150 hover:text-chalk md:inline-block">
              How it works
            </a>
            <a href="#proof" className="hidden rounded-s px-3 py-2 text-sm text-chalk/80 transition-colors duration-150 hover:text-chalk md:inline-block">
              Proof
            </a>
            <a href="#built" className="hidden rounded-s px-3 py-2 text-sm text-chalk/80 transition-colors duration-150 hover:text-chalk md:inline-block">
              How it&apos;s built
            </a>
            <Link href="/play" className="ml-1 inline-flex h-10 items-center rounded-s bg-flare px-4 text-sm font-semibold text-night transition-transform duration-150 active:scale-[0.97]">
              Try it now
            </Link>
          </div>
        </nav>
      </header>

      <main id="main">
        <div id="top" ref={heroRef}>
          <Hero s={s} paused={userPaused} onPause={() => setUserPaused((p) => !p)} />
        </div>
        <Ribbon />
        <Fans />
        <StoryM />
        <WaysM />
        <ScreensM />
        <Demo />
        <ProofM />
        <Built />
        <Founder />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}

const StoryM = memo(GoalStory);
const WaysM = memo(Ways);
const ProofM = memo(ProofLive);
const ScreensM = memo(Screens);

/* ---------- Ribbon: the perimeter board ---------- */

const LOGO = (path: string) => `https://a.espncdn.com/i/${path}.png`;
const COMPS = [
  { name: "Premier League", logo: LOGO("leaguelogos/soccer/500-dark/23") },
  { name: "Champions League", logo: LOGO("leaguelogos/soccer/500-dark/2") },
  { name: "Europa League", logo: LOGO("leaguelogos/soccer/500-dark/2310") },
  { name: "LaLiga", logo: LOGO("leaguelogos/soccer/500-dark/15") },
  { name: "Serie A", logo: LOGO("leaguelogos/soccer/500-dark/12") },
  { name: "Bundesliga", logo: LOGO("leaguelogos/soccer/500-dark/10") },
  { name: "Ligue 1", logo: LOGO("leaguelogos/soccer/500-dark/9") },
  { name: "MLS", logo: LOGO("leaguelogos/soccer/500-dark/19") },
  { name: "NFL", logo: LOGO("teamlogos/leagues/500-dark/nfl") },
  { name: "NBA", logo: LOGO("teamlogos/leagues/500-dark/nba") },
  { name: "NHL", logo: LOGO("teamlogos/leagues/500-dark/nhl") },
  { name: "College football", logo: "https://a.espncdn.com/redesign/assets/img/icons/NCAASports_Football.png" },
  { name: "College basketball", logo: "https://a.espncdn.com/redesign/assets/img/icons/NCAASports_MensBasketball.png" },
];

const Ribbon = memo(function Ribbon() {
  const items = [...COMPS, ...COMPS];
  return (
    <div className="l-ribbon-wrap l-enter overflow-hidden border-y border-line bg-stand/60 py-4" style={{ ["--d" as string]: "800ms" }}>
      <p className="sr-only">Covers {COMPS.map((c) => c.name).join(", ")}.</p>
      <ul className="l-ribbon flex w-max items-center gap-12 pr-12" aria-hidden>
        {items.map((c, i) => (
          <li key={i} className="flex items-center gap-3 whitespace-nowrap">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.logo} alt="" width={40} height={40} loading="eager" decoding="async" className="h-10 w-10 object-contain" />
            <span className="font-display text-title text-chalk/80">{c.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
});

/* ---------- What it means for fans ---------- */

const FAN_FACTS = [
  { t: "First pick in under a minute", b: "Open the link and a wallet with 100 test mUSDC is made for you. No sign-up, no seed phrase, no gas." },
  { t: "Prices from the market", b: "Opening odds come from Polymarket's live prices. Show them as odds, % chance or cents, whichever you read fastest." },
  { t: "Paused on every score", b: "Every goal or score pauses the market on-chain, and every pause is public for anyone to check." },
  { t: "Paid when it settles", b: "Markets resolve on Solana after the whistle. Winnings are yours to collect in one tap." },
];

const Fans = memo(function Fans() {
  const [ref, inView] = useInView<HTMLDivElement>();
  return (
    <section aria-labelledby="fans-title" className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8 lg:py-32">
      <h2 id="fans-title" className="sr-only">
        What it means for fans
      </h2>
      <p className="max-w-[62rem] text-[clamp(1.6rem,3.1vw,2.6rem)] leading-[1.18] font-medium text-chalk">
        You watch the match with your phone in your hand. The price you see should be the market&apos;s. The market should stop when the ball hits the net. And when you win, you
        should be paid when it settles.
      </p>
      <div ref={ref} className="mt-16 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {FAN_FACTS.map((f, i) => (
          <div key={f.t} className={`border-t border-line pt-4 ${inView ? "l-in" : "l-pre"}`} style={{ ["--d" as string]: `${i * 80}ms` }}>
            <h3 className="font-display text-title leading-tight">{f.t}</h3>
            <p className="mt-2 text-chalk/75">{f.b}</p>
          </div>
        ))}
      </div>
    </section>
  );
});

/* ---------- Demo video ---------- */

const Demo = memo(function Demo() {
  const [ref, inView] = useInView<HTMLDivElement>({ once: false, margin: "-20% 0px -20% 0px" });
  const reduced = useReducedMotion();
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v || reduced) return;
    if (inView) v.play().catch(() => {});
    else v.pause();
  }, [inView, reduced]);
  return (
    <section id="demo" aria-labelledby="demo-title" className="border-t border-line">
      <div className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8 lg:py-32">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 id="demo-title" className="font-display text-[clamp(2.6rem,6vw,5.2rem)] leading-[0.9]">
            See it in 47 seconds
          </h2>
          <p className="max-w-[30rem] text-chalk/80">
            An NHL replay on the live app: a pick through the 5-second delay, a goal that suspends the market on-chain, the reopen at the new price, then the suspension log.
          </p>
        </div>
        <div ref={ref} className="mt-10 overflow-hidden rounded-l bg-stand ring-1 ring-line">
          <video
            ref={video}
            className="block aspect-[1440/900] w-full"
            src="/landing/inplay-demo.mp4"
            poster="/landing/inplay-demo-poster.jpg"
            muted
            playsInline
            loop
            controls
            preload="none"
            aria-label="Demo: an in-play pick, a goal, the on-chain suspension and the reopen"
          />
        </div>
      </div>
    </section>
  );
});

/* ---------- How it's built ---------- */

const NODES = [
  { t: "Match feeds", b: "ESPN play-by-play, read every 3 seconds. Polymarket for fair prices." },
  { t: "Live loop", b: "Opens, suspends, reprices and resolves markets as the game moves." },
  { t: "Accana program", b: "Anchor, on Solana. The community pool, locked-odds accas, and authority over every market." },
  { t: "PREDICT pm-AMM", b: "The engine for every market you trade. Our program creates, seeds, suspends and resolves them by CPI." },
  { t: "Your phone", b: "A wallet made for you on arrival. The house pays the gas; you just tap." },
];

const WHY = [
  { t: "Pausing has to be instant and cheap", b: "A suspension is one transaction that confirms in about a second for a fraction of a cent, so the house can pause every market on every score." },
  { t: "Small markets have to be affordable", b: "Every goal window is its own market, about ten a match. That only works when opening one costs next to nothing." },
  { t: "Settlement has to be public", b: "The pool, the accas and every result live on-chain, so anyone can check the house without trusting it." },
];

const Built = memo(function Built() {
  const [ref, inView] = useInView<HTMLDivElement>({ once: false });
  return (
    <section id="built" aria-labelledby="built-title" className="border-t border-line">
      <div className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8 lg:py-32">
        <h2 id="built-title" className="font-display text-[clamp(2.6rem,6vw,5.2rem)] leading-[0.9]">
          How it&apos;s built
        </h2>
        <p className="mt-5 max-w-[38rem] text-lead leading-relaxed text-chalk/80">
          Built during the Solana Perps &amp; Prediction Markets Hackathon. The market engine is PREDICT&apos;s pm-AMM; Accana is the sportsbook layer on top of it.
        </p>

        <div ref={ref} className="mt-14 flex flex-col lg:flex-row lg:items-stretch">
          {NODES.map((n, i) => (
            <div key={n.t} className="flex flex-col lg:flex-1 lg:flex-row">
              <div className={`rounded-m p-4 ring-1 lg:flex-1 ${i === 3 ? "bg-flare/10 ring-flare/50" : "bg-stand ring-line"}`}>
                <h3 className="font-display text-title leading-tight">{n.t}</h3>
                <p className="mt-2 text-sm text-chalk/75">{n.b}</p>
              </div>
              {i < NODES.length - 1 && (
                <div className={`l-wire relative mx-auto h-8 w-px bg-line lg:mx-0 lg:h-px lg:w-8 lg:self-center ${inView ? "l-run" : ""}`} aria-hidden>
                  <span className="l-packet" style={{ ["--d" as string]: `${i * 360}ms` }} />
                </div>
              )}
            </div>
          ))}
        </div>

        <h3 className="mt-20 font-display text-dm leading-none">Why Solana</h3>
        <div className="mt-8 grid gap-x-8 gap-y-10 md:grid-cols-3">
          {WHY.map((w) => (
            <div key={w.t} className="border-t border-line pt-4">
              <h4 className="font-semibold text-lead leading-snug">{w.t}</h4>
              <p className="mt-2 text-chalk/75">{w.b}</p>
            </div>
          ))}
        </div>

        <dl className="mt-16 grid gap-4 text-sm sm:grid-cols-2">
          <IdRow label="Accana program (devnet)" id={ACCANA_PROGRAM} />
          <IdRow label="PREDICT pm-AMM" id={PMAMM_PROGRAM} />
        </dl>
      </div>
    </section>
  );
});

function IdRow({ label, id }: { label: string; id: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-m bg-stand px-4 py-3 ring-1 ring-line">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0">
        <a href={`https://solscan.io/account/${id}?cluster=devnet`} target="_blank" rel="noreferrer" className="block truncate font-medium num underline decoration-line underline-offset-4 hover:decoration-chalk">
          {id}
        </a>
      </dd>
    </div>
  );
}

/* ---------- Who's building it ---------- */

const TRACK = [
  { n: "1.06M", t: "pay-per-view buys", b: "Led the launch of DAZN pay-per-view. Canelo vs GGG III sold 1.06 million worldwide." },
  { n: "200+", t: "markets in one launch", b: "Took NFL Game Pass onto DAZN with a free tier, and moved 2 million paying subscribers across." },
  { n: "1st", t: "live sport in mixed reality", b: "Jake Paul vs Nate Diaz, streamed live into Meta Quest headsets." },
];

const Founder = memo(function Founder() {
  const [ref, inView] = useInView<HTMLDivElement>();
  return (
    <section id="founder" aria-labelledby="founder-title" className="border-t border-line">
      <div ref={ref} className="mx-auto grid max-w-[1400px] gap-10 px-5 py-24 sm:px-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)] lg:gap-16 lg:py-32">
        <div>
          <h2 id="founder-title" className="font-display text-[clamp(2.6rem,6vw,5.2rem)] leading-[0.9]">
            Who&apos;s building it
          </h2>
          <div className="mt-10 flex items-center gap-5">
            <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-l bg-stand ring-1 ring-line sm:h-36 sm:w-36">
              <Image
                src="/landing/kieran.jpg"
                alt="Kieran Goodacre"
                width={420}
                height={420}
                sizes="144px"
                className={`h-full w-full object-cover ${inView ? "l-wipe" : "opacity-0"}`}
              />
              <span className="absolute right-2 bottom-2 h-3 w-3 rounded-full bg-flare ring-2 ring-night" aria-hidden />
            </div>
            <div>
              <div className="font-display text-title leading-tight">Kieran Goodacre</div>
              <div className="mt-1 text-chalk/75">Founder, Accana</div>
              <div className="text-sm text-muted">Former Head of Product, Growth &amp; Monetisation, DAZN</div>
            </div>
          </div>
          <p className="mt-8 max-w-[34rem] text-lead leading-relaxed text-chalk/85">
            I spent six years at DAZN taking new ways to pay for live sport to fans in 200+ markets. Matchday markets should feel the same way: fast on a phone, honest about the
            price, and owned by the people who use them. I built Accana solo during the hackathon. Reach out to collaborate and make it a reality.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="mailto:goodacre14@gmail.com?subject=Accana%3A%20let%27s%20collaborate"
              className="inline-flex h-12 items-center rounded-m bg-flare px-5 font-semibold text-night transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]"
            >
              Email me to collaborate
            </a>
            <a
              href="https://www.linkedin.com/in/kieran-goodacre/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center rounded-m px-5 font-medium text-chalk ring-1 ring-line transition-colors duration-150 hover:bg-faint"
            >
              LinkedIn
            </a>
          </div>
          <a
            href="https://kieran-goodacre.vercel.app/"
            target="_blank"
            rel="noreferrer"
            className="mt-5 inline-block text-sm text-muted underline decoration-line underline-offset-4 transition-colors duration-150 hover:text-chalk"
          >
            The rest of my track record
          </a>
        </div>

        <ul className="self-end">
          {TRACK.map((x, i) => (
            <li
              key={x.t}
              className={`grid grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] gap-x-6 border-t border-line py-6 last:border-b sm:grid-cols-[9rem_minmax(0,1fr)] ${inView ? "l-in" : "l-pre"}`}
              style={{ ["--d" as string]: `${150 + i * 90}ms` }}
            >
              <div className="font-display text-[clamp(2.4rem,4.4vw,3.6rem)] leading-none num">{x.n}</div>
              <div>
                <div className="font-semibold">{x.t}</div>
                <p className="mt-1 text-chalk/75">{x.b}</p>
              </div>
            </li>
          ))}
          <li className={`pt-5 text-sm text-muted ${inView ? "l-in" : "l-pre"}`} style={{ ["--d" as string]: "450ms" }}>
            Before DAZN, built and sold ReferralHero. Since, Head of Product at Sciensus and co-founder of Eonera, AI agents for healthcare.
          </li>
        </ul>
      </div>
    </section>
  );
});

/* ---------- Closing call ---------- */

const Closing = memo(function Closing() {
  return (
    <section aria-labelledby="close-title" className="relative overflow-hidden border-t border-line">
      <div className="mx-auto max-w-[1400px] px-5 py-28 sm:px-8 lg:py-40">
        <h2 id="close-title" className="font-display text-[clamp(3rem,9vw,8.5rem)] leading-[0.86] font-black">
          Kick-off is
          <br />
          whenever you
          <br />
          open it
        </h2>
        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-5">
          <Link
            href="/play"
            className="inline-flex h-14 items-center rounded-m bg-flare px-7 text-lead font-semibold text-night transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]"
          >
            Try it now
          </Link>
          <p className="max-w-[30rem] text-chalk/80">
            If nothing is live, you land in a replay at 3× speed with goal windows from the first minute. 100 test mUSDC is waiting for you.
          </p>
        </div>
      </div>
    </section>
  );
});

function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-5 py-10 text-sm text-muted sm:px-8 md:flex-row md:items-start md:justify-between">
        <div className="max-w-[40rem] space-y-2">
          <div className="flex items-center gap-2.5 text-chalk">
            <LogoBall state="settled" size={22} title="Accana" />
            <span className="font-display text-title">Accana</span>
          </div>
          <p>
            Test money only, on Solana devnet. Nothing here is real-money gambling, and it is for people aged 18 and over. Unofficial demo: not affiliated with or endorsed by any
            league or club.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/play" className="hover:text-chalk">
            Open the app
          </Link>
          <Link href="/proof" className="hover:text-chalk">
            Suspension log
          </Link>
          <a href="#demo" className="hover:text-chalk">
            Demo video
          </a>
        </nav>
      </div>
    </footer>
  );
}
