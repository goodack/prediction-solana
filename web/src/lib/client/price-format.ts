"use client";
/**
 * How prices are shown: decimal odds (sportsbook), chance (%) or cents per 1.00 payout
 * (Polymarket style). A device-level preference in localStorage, shared by every component
 * through useSyncExternalStore. All three come from the same decimal odds, so they include the
 * same fee or margin: chance = 1 / odds, cents = 100 / odds.
 */
import { useSyncExternalStore } from "react";
import { fmtOdds } from "./odds";

export type PriceFormat = "odds" | "pct" | "cents";
export const PRICE_FORMATS: { key: PriceFormat; label: string; name: string }[] = [
  { key: "odds", label: "Odds", name: "Decimal odds" },
  { key: "pct", label: "%", name: "Chance" },
  { key: "cents", label: "¢", name: "Cents per 1.00 payout" },
];

const KEY = "accana-price-format";
const listeners = new Set<() => void>();

function read(): PriceFormat {
  try {
    const v = localStorage.getItem(KEY);
    return v === "pct" || v === "cents" ? v : "odds";
  } catch {
    return "odds";
  }
}

export function setPriceFormat(f: PriceFormat) {
  try {
    localStorage.setItem(KEY, f);
  } catch {
    /* private mode: session only */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key === KEY && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function usePriceFormat(): PriceFormat {
  return useSyncExternalStore(subscribe, read, () => "odds");
}

/** Format decimal odds in the chosen style: "2.30", "43%" or "43¢". */
export function fmtPrice(odds: number | null | undefined, f: PriceFormat): string {
  if (odds == null || !(odds > 0)) return "–";
  if (f === "odds") return fmtOdds(odds);
  const v = 100 / odds;
  const s = v < 1 ? "<1" : v < 10 ? String(Math.round(v * 10) / 10) : String(Math.round(v));
  return f === "pct" ? `${s}%` : `${s}¢`;
}
