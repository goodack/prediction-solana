"use client";
import { useEffect, useRef, useState } from "react";
import type { FixtureView, MarketView } from "@/lib/state-types";
import { decimalOdds, sidePrice } from "@/lib/client/odds";
import { fmtPrice, PRICE_FORMATS, setPriceFormat, usePriceFormat } from "@/lib/client/price-format";
import { useApp, selectionId } from "./store";

/** Official club crest / competition logo (ESPN CDN), with a quiet fallback. */
export function Crest({ src, alt, size = 28, className = "" }: { src?: string; alt: string; size?: number; className?: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) {
    return (
      <span
        aria-label={alt}
        className={`inline-grid shrink-0 place-items-center rounded-full bg-faint text-[10px] font-semibold text-muted ${className}`}
        style={{ width: size, height: size }}
      >
        {alt.slice(0, 3).toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={size} height={size} loading="lazy" onError={() => setBad(true)} className={`shrink-0 object-contain ${className}`} style={{ width: size, height: size }} />
  );
}

export type BallState = "live" | "suspended" | "settled" | "idle";
const BALL: Record<BallState, string> = { live: "#FF5A1F", suspended: "#FFD23F", settled: "#2BD687", idle: "#FF5A1F" };

/** The Accana mark: the ball in the goal mouth mirrors market state. */
export function LogoBall({ state = "idle", size = 28, title }: { state?: BallState; size?: number; title?: string }) {
  return (
    <svg viewBox="4 4 56 56" width={size} height={size} role="img" aria-label={title ?? `Accana: ${state}`}>
      <path d="M32 6 L58 58 L45 58 L32 32 L19 58 L6 58 Z" fill="#F3EFE6" />
      <circle cx="32" cy="49.97" r="5" fill={BALL[state]} style={{ transition: "fill 300ms ease" }} />
    </svg>
  );
}

export function LiveDot({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`live-dot inline-block h-2 w-2 rounded-full bg-flare ${className}`} />;
}

/** Remember the previous value so a price change can flash. */
function useTick(value: number | null) {
  const prev = useRef(value);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  useEffect(() => {
    if (value != null && prev.current != null && Math.abs(value - prev.current) > 0.004) {
      setDir(value > prev.current ? "up" : "down");
      const t = setTimeout(() => setDir(null), 950);
      prev.current = value;
      return () => clearTimeout(t);
    }
    prev.current = value;
  }, [value]);
  return dir;
}

export function pickLabel(f: Pick<FixtureView, "home" | "away">, m: MarketView, side: "yes" | "no"): string {
  if (m.kind === "1X2:H") return f.home.short;
  if (m.kind === "1X2:A") return f.away.short;
  if (m.kind === "1X2:D") return "Draw";
  if (m.kind === "OU25") return side === "yes" ? "Over 2.5 goals" : "Under 2.5 goals";
  if (m.kind === "ML:H") return f.home.short;
  if (m.kind === "ML:A") return f.away.short;
  if (m.kind === "TOT") return `${side === "yes" ? "Over" : "Under"} ${m.label}`;
  if (m.kind.startsWith("LW:")) return side === "yes" ? f.home.short : f.away.short;
  if (m.window) {
    const range = `${m.window.start}'–${m.window.end === 45 || m.window.end === 90 ? `${m.window.end}'+` : `${m.window.end}'`}`;
    return side === "yes" ? `Goal ${range}` : `No goal ${range}`;
  }
  return m.label;
}

export function marketTitle(m: MarketView): string {
  if (m.kind.startsWith("1X2")) return "Match result";
  if (m.kind.startsWith("ML")) return "Moneyline";
  if (m.kind === "TOT") return "Total";
  if (m.kind === "OU25") return "Total goals";
  if (m.kind.startsWith("LW:")) return "To win, in play";
  return "Goal window";
}

/** A price button: back a selection, priced in the visitor's chosen format (odds, % or ¢). Handles open / suspended / closed / settled states. */
export function OddsButton({
  fixture,
  market,
  side,
  label,
  compact = false,
}: {
  fixture: FixtureView;
  market?: MarketView;
  side: "yes" | "no";
  label?: string;
  compact?: boolean;
}) {
  const { selections, toggleSelection } = useApp();
  const p = market ? sidePrice(market, side) : null;
  const odds = decimalOdds(p);
  const dir = useTick(odds);
  const fmt = usePriceFormat();
  if (!market) {
    return (
      <div className={`flex flex-col items-center justify-center rounded-s bg-faint text-muted ${compact ? "h-11 min-w-14 lg:h-10" : "h-14"}`}>
        {label && !compact && <span className="text-xs">{label}</span>}
        <span className="num text-sm">–</span>
      </div>
    );
  }
  const id = selectionId(market.address, side);
  const selected = selections.some((s) => s.id === id);
  const open = market.status === "open" && odds != null;
  const won = market.status === "settled" && (market.winningSide === 1) === (side === "yes");
  const name = label ?? pickLabel(fixture, market, side);

  let body: React.ReactNode;
  if (market.status === "suspended") body = <span className="text-[11px] font-semibold text-night">Suspended</span>;
  else if (market.status === "settled") body = <span className={`text-xs font-semibold ${won ? "text-night" : "text-muted"}`}>{won ? "Won" : "Lost"}</span>;
  else if (!open) body = <span className="text-xs text-muted">Closed</span>;
  else body = <span className={`num font-semibold ${compact ? "text-sm" : "text-base"} ${dir === "up" ? "tick-up" : dir === "down" ? "tick-down" : ""}`}>{fmtPrice(odds, fmt)}</span>;

  const tone =
    market.status === "suspended"
      ? "bg-card text-night"
      : market.status === "settled" && won
        ? "bg-proof text-night"
        : selected
          ? "bg-flare text-night"
          : open
            ? "bg-faint text-chalk ring-1 ring-line hover:ring-chalk/30 active:scale-[0.98]"
            : "bg-faint text-muted";

  return (
    <button
      type="button"
      disabled={!open}
      aria-pressed={selected}
      aria-label={`${name} ${open ? `at ${fmtPrice(odds, fmt)}` : market.status}`}
      onClick={() => toggleSelection({ fixture, market, side, label: name })}
      className={`flex flex-col items-center justify-center rounded-s px-2 transition-[background-color,transform] duration-150 ${compact ? "h-11 min-w-14 lg:h-10" : "h-14"} ${tone} ${open ? "cursor-pointer" : "cursor-default"}`}
    >
      {!compact && <span className={`max-w-full truncate text-xs ${selected || market.status !== "open" ? "" : "text-muted"}`}>{name}</span>}
      {body}
    </button>
  );
}

/** Odds / % / ¢: how every price on the site is shown. Remembered on this device. */
export function PriceFormatToggle({ className = "" }: { className?: string }) {
  const fmt = usePriceFormat();
  return (
    <div role="radiogroup" aria-label="Show prices as" className={`flex rounded-full bg-stand p-0.5 ring-1 ring-line ${className}`}>
      {PRICE_FORMATS.map((f) => (
        <button
          key={f.key}
          type="button"
          role="radio"
          aria-checked={fmt === f.key}
          aria-label={f.name}
          title={f.name}
          onClick={() => setPriceFormat(f.key)}
          className={`h-11 min-w-11 rounded-full px-3 text-sm font-semibold transition-colors duration-150 lg:h-9 ${fmt === f.key ? "bg-chalk text-night" : "text-muted hover:text-chalk"}`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}
