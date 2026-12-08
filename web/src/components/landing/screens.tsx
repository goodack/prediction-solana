"use client";
import Image from "next/image";
import { useEffect, useRef } from "react";
import { useInView, useReducedMotion } from "./motion";

const FACTS = [
  { t: "Nothing to install", b: "It runs in any browser. Open the link and you're in, with a wallet made for you." },
  { t: "Phone first", b: "Bottom tabs, a slip that rises from your thumb, and tap targets sized for a sofa during a match." },
  { t: "Big screen too", b: "On a laptop the match, its markets and your slip sit side by side." },
];

/** Real captures of the live app (Leeds v Ipswich replay, 8 Dec) in a browser and a phone. */
export function Screens() {
  const [ref, inView] = useInView<HTMLDivElement>({ margin: "0px 0px -20% 0px" });
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLDivElement>(null);

  // Counter-motion: the phone drifts up a little faster than the browser as you scroll past
  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = stage.current;
        const ph = phone.current;
        if (!el || !ph) return;
        const r = el.getBoundingClientRect();
        const progress = Math.min(1, Math.max(-1, (r.top + r.height / 2 - window.innerHeight / 2) / window.innerHeight));
        ph.style.translate = `0 ${progress * 48}px`;
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
    };
  }, [reduced]);

  return (
    <section aria-labelledby="screens-title" className="border-t border-line">
      <div ref={ref} className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8 lg:py-32">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-end lg:gap-16">
          <h2 id="screens-title" className="font-display text-[clamp(2.6rem,6vw,5.2rem)] leading-[0.9]">
            Made for the phone
            <br />
            in your hand
          </h2>
          <p className="max-w-[34rem] text-lead leading-relaxed text-chalk/80">
            The same markets and the same slip on any screen. On a phone it&apos;s one thumb: tap a price, back it, done. These are real screens from the live app.
          </p>
        </div>

        <div ref={stage} className="relative mt-14 pb-10 sm:pb-16 lg:pr-[14%]">
          {/* Browser */}
          <div className={`overflow-hidden rounded-l bg-stand shadow-[0_40px_90px_-40px_rgb(0_0_0/0.9)] ring-1 ring-line ${inView ? "l-card-in" : "opacity-0"}`}>
            <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
              <div className="flex gap-1.5" aria-hidden>
                <span className="h-2.5 w-2.5 rounded-full bg-chalk/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-chalk/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-chalk/15" />
              </div>
              <div className="mx-auto flex min-w-0 max-w-[26rem] flex-1 items-center justify-center gap-2 rounded-s bg-night/60 px-3 py-1 text-xs text-muted">
                <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden>
                  <rect x="0.5" y="5" width="9" height="6.5" rx="1.5" fill="currentColor" />
                  <path d="M2.5 5V3.5a2.5 2.5 0 0 1 5 0V5" fill="none" stroke="currentColor" strokeWidth="1.3" />
                </svg>
                <span className="truncate">accana.vercel.app</span>
              </div>
              <span className="w-[42px]" aria-hidden />
            </div>
            <Image
              src="/landing/app-desktop.jpg"
              alt="Accana on a laptop: a Leeds v Ipswich replay at 1–0 with an open goal window, the line-ups and the slip side by side"
              width={1920}
              height={1200}
              sizes="(min-width: 1400px) 1150px, 86vw"
              className="block h-auto w-full"
            />
          </div>

          {/* Phone */}
          <div
            ref={phone}
            className="absolute right-0 bottom-0 w-[34%] max-w-[300px] min-w-[132px] sm:w-[28%] lg:w-[24%]"
            style={{ willChange: "translate" }}
          >
            <div
              className={`rounded-[clamp(22px,3.4vw,44px)] bg-night p-[clamp(5px,0.7vw,10px)] shadow-[0_40px_80px_-30px_rgb(0_0_0/0.95)] ring-1 ring-chalk/15 ${inView ? "l-card-in" : "opacity-0"}`}
              style={{ ["--d" as string]: "180ms" }}
            >
              <div className="relative overflow-hidden rounded-[clamp(17px,2.7vw,34px)]">
                <Image
                  src="/landing/app-phone.jpg"
                  alt="Accana on a phone: the same replay with the goal window open at 3.58 for a goal, 1.35 for no goal"
                  width={780}
                  height={1688}
                  sizes="(min-width: 1024px) 300px, 34vw"
                  className="block h-auto w-full"
                />
                <span className="absolute top-[1.2%] left-1/2 h-[2.6%] w-[30%] -translate-x-1/2 rounded-full bg-night" aria-hidden />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 grid gap-x-8 gap-y-8 sm:grid-cols-3">
          {FACTS.map((f, i) => (
            <div key={f.t} className={`border-t border-line pt-4 ${inView ? "l-in" : "l-pre"}`} style={{ ["--d" as string]: `${300 + i * 80}ms` }}>
              <h3 className="font-display text-title leading-tight">{f.t}</h3>
              <p className="mt-2 text-chalk/75">{f.b}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
