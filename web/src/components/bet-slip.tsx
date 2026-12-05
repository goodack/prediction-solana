"use client";
/**
 * Bet slip, laid out like a betting-shop slip: singles first, then the multiple. As soon as there
 * are picks from two or more matches the accumulator line (Double, Treble, 4-fold…) is always
 * shown with its odds and potential returns; one button places every bet that has a stake.
 */
import { useEffect, useMemo, useState } from "react";
import type { AccaQuote } from "@/lib/pricing/acca";
import { quoteAcca, quoteSingle, signAndSend, txUrl, type SingleRoute } from "@/lib/client/api";
import { decimalOdds, estimateReturn, fmtOdds, fmtPct, sidePrice, usd } from "@/lib/client/odds";
import { findMarket, useApp, type Selection } from "./store";
import type { StateView } from "@/lib/state-types";
import { systemCombos, systemsFor, type SystemBet } from "@/lib/pricing/systems";

const DEFAULT_SINGLE = "5";
const DEFAULT_ACCA = "5";
const LEG_MARGIN = 0.05;
const MAX_ACCA_STAKE = 25;
const MAX_SINGLE_STAKE = 25;

const FOLDS = ["", "", "Double", "Treble", "4-fold accumulator", "5-fold accumulator"];

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export const FOLD_NAMES = FOLDS;



/** Short leg name for the multiple's summary line (a draw needs its match). */
const legName = (l: Selection) => (l.kind === "1X2:D" ? `Draw (${l.fixtureName})` : l.label);

/** Indicative acca odds (same rule as the house quote: shorter of fair/spot per leg, 5% per leg). */
function legOdds(state: StateView | null, l: Selection): number | null {
  const m = findMarket(state, l.market)?.market;
  if (!m || m.status !== "open" || m.price == null) return null;
  const spot = l.side === "yes" ? m.price : 1 - m.price;
  const fair = l.side === "yes" ? m.seedPrice : 1 - m.seedPrice;
  return 1 / Math.max(spot, fair);
}

/** Potential return of a system bet if every leg wins, at `stake` per bet. */
function systemReturns(state: StateView | null, legs: Selection[], sys: SystemBet, stake: number): number {
  let total = 0;
  for (const c of systemCombos(legs.length, sys)) {
    const odds = c.map((i) => legOdds(state, legs[i]));
    if (odds.some((o) => o == null)) return 0;
    const raw = (odds as number[]).reduce((a, b) => a * b, 1);
    // singles pay AMM odds (~fee-adjusted); multiples carry 5% per leg
    total += stake * (c.length === 1 ? raw * 0.98 : Math.floor(raw * Math.pow(1 - LEG_MARGIN, c.length) * 100) / 100);
  }
  return total;
}

export function indicativeOdds(state: StateView | null, legs: Selection[]): number | null {
  let odds = 1;
  for (const l of legs) {
    const m = findMarket(state, l.market)?.market;
    if (!m || m.status !== "open" || m.price == null) return null;
    const spot = l.side === "yes" ? m.price : 1 - m.price;
    const fair = l.side === "yes" ? m.seedPrice : 1 - m.seedPrice;
    odds /= Math.max(spot, fair);
  }
  return Math.floor(odds * Math.pow(1 - LEG_MARGIN, legs.length) * 100) / 100;
}

export function BetSlip({ onDone }: { onDone?: () => void }) {
  const { selections, state, me, signer, removeSelection, clearSelections, pushReceipt, refreshMe, receipts } = useApp();
  const [stakes, setStakes] = useState<Record<string, string>>({});
  const [accaStake, setAccaStake] = useState(DEFAULT_ACCA);
  const [sysStakes, setSysStakes] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<{ quote: AccaQuote; sig: string } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [routes, setRoutes] = useState<Record<string, SingleRoute & { key: string }>>({});
  const now = useNow();

  const legs = useMemo(() => selections.filter((s) => !s.inPlay), [selections]);
  const sameMatch = new Set(legs.map((l) => l.fixtureId)).size !== legs.length;
  const accaPossible = legs.length >= 2 && legs.length <= 5 && !sameMatch;
  const accaNote =
    legs.length > 5
      ? "An accumulator can have up to five legs."
      : sameMatch && legs.length >= 2
        ? "Two picks from the same match can't go in one accumulator."
        : legs.length >= 2 && legs.length !== selections.length
          ? "In-play goal windows are singles only."
          : null;

  // a single pick defaults to a stake; with several, stakes start empty (like a shop slip)
  const singleStake = (id: string) => stakes[id] ?? (selections.length === 1 ? DEFAULT_SINGLE : "");
  const accaAmount = accaPossible ? Number(accaStake) || 0 : 0;

  // liquidity router: each pre-match single is priced for its stake (our market vs Polymarket's
  // order book); re-priced when the stake changes and every 20 s
  const routeKey = selections
    .filter((s) => !s.inPlay)
    .map((s) => `${s.id}=${singleStake(s.id)}`)
    .join(",");
  const tick20 = Math.floor(now / 20_000);
  useEffect(() => {
    if (!signer) return;
    let alive = true;
    const t = setTimeout(() => {
      for (const s of selections) {
        const amt = Number(singleStake(s.id)) || 0;
        if (s.inPlay || !(amt >= 1) || amt > MAX_SINGLE_STAKE) continue;
        const key = `${s.id}=${amt}`;
        quoteSingle(signer.publicKey.toBase58(), s.market, s.side, amt)
          .then((r) => alive && setRoutes((x) => ({ ...x, [s.id]: { ...r, key } })))
          .catch(() => alive && setRoutes((x) => ({ ...x, [s.id]: { route: null, depth: null, key } })));
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [routeKey, signer, tick20]); // eslint-disable-line react-hooks/exhaustive-deps
  const routeFor = (s: Selection) => {
    const r = routes[s.id];
    return r && r.key === `${s.id}=${Number(singleStake(s.id)) || 0}` ? r : undefined;
  };

  // live house quote for the multiple (locked odds, 30 s), refreshed as legs/stake change or expire
  const quoteKey = legs.map((l) => l.id).join(",") + "|" + accaStake;
  useEffect(() => {
    setQuote(null);
    setQuoteError(null);
    if (!signer || !accaPossible || !(accaAmount >= 1) || accaAmount > MAX_ACCA_STAKE) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const q = await quoteAcca(signer.publicKey.toBase58(), legs.map((l) => ({ market: l.market, side: l.side === "yes" ? 1 : 2 })), accaAmount);
        if (alive) setQuote(q);
      } catch (e) {
        if (alive) setQuoteError((e as Error).message);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [quoteKey, signer, accaPossible]); // eslint-disable-line react-hooks/exhaustive-deps

  const secsLeft = quote ? Math.max(0, quote.quote.expiry - Math.floor(now / 1000)) : 0;
  useEffect(() => {
    if (quote && secsLeft <= 2 && !busy) {
      // re-quote just before expiry so the shown odds are always placeable
      setQuote(null);
      if (signer && accaPossible && accaAmount >= 1) {
        quoteAcca(signer.publicKey.toBase58(), legs.map((l) => ({ market: l.market, side: l.side === "yes" ? 1 : 2 })), accaAmount)
          .then(setQuote)
          .catch((e) => setQuoteError((e as Error).message));
      }
    }
  }, [secsLeft]); // eslint-disable-line react-hooks/exhaustive-deps

  if (selections.length === 0) {
    return (
      <div className="space-y-4">
        <p className="rounded-m bg-faint p-4 text-sm text-muted">Tap a price to add it here. Picks from two or more matches build an accumulator automatically.</p>
        <Receipts receipts={receipts} />
        <SaveYourBets />
      </div>
    );
  }

  const accaOdds = quote?.quote.offeredDecimal ?? indicativeOdds(state, legs);
  const accaReturns = accaOdds ? accaAmount * accaOdds : 0;
  const singles = selections.map((s) => ({ s, stake: Number(singleStake(s.id)) || 0 }));
  const singlesStake = singles.reduce((a, x) => a + x.stake, 0);
  const systems = accaPossible ? systemsFor(legs.length) : [];
  const sysRows = systems.map((sys) => {
    const per = Number(sysStakes[sys.key] ?? "") || 0;
    const bets = systemCombos(legs.length, sys).length;
    return { sys, per, bets, total: per * bets, returns: per > 0 ? systemReturns(state, legs, sys, per) : 0 };
  });
  const sysStake = sysRows.reduce((a, r) => a + r.total, 0);
  const totalStake = singlesStake + accaAmount + sysStake;
  const betCount = singles.filter((x) => x.stake > 0).length + (accaAmount > 0 ? 1 : 0) + sysRows.reduce((a, r) => a + (r.per > 0 ? r.bets : 0), 0);
  const balance = me?.usdc ?? 0;
  const accaBlocked = accaAmount > 0 && (!quote || !!quoteError);
  const singleInvalid = singles.some((x) => x.stake > 0 && (x.stake < 1 || x.stake > MAX_SINGLE_STAKE));

  const placeAll = async () => {
    if (!signer) return;
    setError(null);
    // picks behind a bet that didn't go through stay on the slip so they can be fixed
    const keep = new Set<string>();
    for (const { s, stake } of singles) {
      if (!(stake > 0)) continue;
      setBusy(s.inPlay ? `Holding ${s.label} for the 5 s bet delay` : `Placing ${s.label}`);
      try {
        // fresh route at the moment of placing (prices move; quotes last 30 s)
        const r = s.inPlay ? null : await quoteSingle(signer.publicKey.toBase58(), s.market, s.side, stake).catch(() => null);
        if (r?.route?.best === "polymarket" && r.quote && r.sig) {
          const sig = await signAndSend(signer, { kind: "acca", quote: r.quote, sig: r.sig });
          pushReceipt({ title: `Bet placed: ${s.label} @ ${r.quote.offeredDecimal.toFixed(2)}`, detail: `${usd(stake)} mUSDC at locked odds, priced on Polymarket's order book; returns ${usd(r.quote.payout / 1e6)}`, sig, ok: true });
          continue;
        }
        const sig = await signAndSend(signer, { kind: "single", market: s.market, side: s.side, amount: stake });
        pushReceipt({ title: `Bet placed: ${s.label}`, detail: `${usd(stake)} mUSDC single on ${s.fixtureName}`, sig, ok: true });
      } catch (e) {
        const msg = (e as Error).message;
        setError(`${s.label}: ${msg}`);
        pushReceipt({ title: `Not placed: ${s.label}`, detail: msg, ok: false });
        keep.add(s.id);
      }
    }
    if (accaAmount > 0 && quote) {
      setBusy(`Locking your ${FOLDS[legs.length].toLowerCase()} at ${quote.quote.offeredDecimal.toFixed(2)}`);
      try {
        const sig = await signAndSend(signer, { kind: "acca", quote: quote.quote, sig: quote.sig });
        pushReceipt({
          title: `Acca placed at ${quote.quote.offeredDecimal.toFixed(2)}`,
          detail: `${FOLDS[legs.length]}: ${usd(accaAmount)} mUSDC to return ${usd(quote.quote.payout / 1e6)}`,
          sig,
          ok: true,
        });
      } catch (e) {
        const msg = (e as Error).message;
        setError(`Accumulator: ${msg}`);
        pushReceipt({ title: "Accumulator not placed", detail: msg, ok: false });
        legs.forEach((l) => keep.add(l.id));
      }
    }
    for (const r of sysRows) {
      if (!(r.per > 0)) continue;
      const cs = systemCombos(legs.length, r.sys);
      let placed = 0;
      for (const [n, c] of cs.entries()) {
        setBusy(`${r.sys.name}: placing ${n + 1} of ${cs.length}`);
        const ls = c.map((i) => legs[i]);
        try {
          if (ls.length === 1) {
            await signAndSend(signer, { kind: "single", market: ls[0].market, side: ls[0].side, amount: r.per });
          } else {
            const q = await quoteAcca(signer.publicKey.toBase58(), ls.map((l) => ({ market: l.market, side: l.side === "yes" ? 1 : 2 })), r.per);
            await signAndSend(signer, { kind: "acca", quote: q.quote, sig: q.sig });
          }
          placed++;
        } catch (e) {
          setError(`${r.sys.name} (${ls.map(legName).join(", ")}): ${(e as Error).message}`);
          ls.forEach((l) => keep.add(l.id));
        }
      }
      pushReceipt({
        title: `${r.sys.name} placed: ${placed} of ${cs.length} bets`,
        detail: `${usd(r.per)} mUSDC per bet, ${usd(placed * r.per)} mUSDC total`,
        ok: placed === cs.length,
      });
    }
    setBusy(null);
    refreshMe();
    if (keep.size > 0) {
      for (const s of selections) if (!keep.has(s.id)) removeSelection(s.id);
      return;
    }
    clearSelections();
    setStakes({});
    setSysStakes({});
    setAccaStake(DEFAULT_ACCA);
    onDone?.();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-medium text-muted">Singles</h3>
        <button onClick={clearSelections} className="text-sm text-muted hover:text-chalk">
          Clear all
        </button>
      </div>
      <ul className="space-y-2">
        {selections.map((s) => (
          <SingleLine key={s.id} s={s} route={routeFor(s)} stake={singleStake(s.id)} onStake={(v) => setStakes((x) => ({ ...x, [s.id]: v }))} onRemove={() => removeSelection(s.id)} />
        ))}
      </ul>

      {legs.length >= 2 && (
        <section aria-label="Multiples" className="space-y-2 pt-1">
          <h3 className="text-sm font-medium text-muted">Multiples</h3>
          {accaPossible ? (
            <div className="rounded-m bg-night/50 p-3 ring-1 ring-flare/50">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{FOLDS[legs.length]}</div>
                  <div className="truncate text-xs text-muted">{legs.map(legName).join(", ")}</div>
                </div>
                <div className="text-right">
                  <div className="font-display num text-h leading-none">{accaOdds ? accaOdds.toFixed(2) : "–"}</div>
                  <div className="mt-1 text-[11px] text-muted num">{quote ? `Locked for ${secsLeft}s` : accaAmount >= 1 ? "Getting locked odds" : "Odds lock when you place"}</div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <StakeInput value={accaStake} onChange={setAccaStake} label="Accumulator stake" />
                <Returns value={accaReturns} />
              </div>
              {quoteError && <p className="mt-2 text-xs">{quoteError}</p>}
              {accaAmount > MAX_ACCA_STAKE && <p className="mt-2 text-xs">Accumulator stakes go up to {MAX_ACCA_STAKE} mUSDC.</p>}
            </div>
          ) : (
            <p className="rounded-m bg-faint p-3 text-xs text-muted">{accaNote}</p>
          )}
          {accaPossible && accaNote && <p className="text-xs text-muted">{accaNote}</p>}
          {sysRows.length > 0 && (
            <div className="space-y-2 pt-1">
              <h3 className="text-sm font-medium text-muted">Full cover</h3>
              <p className="text-xs text-muted">Every combination of your picks, so you can still win if a leg loses. Stake is per bet.</p>
              <ul className="space-y-2">
                {sysRows.map((r) => (
                  <li key={r.sys.key} className="rounded-m bg-faint p-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-medium">{r.sys.name}</span>
                        <span className="ml-2 text-xs text-muted num">{r.bets} bets</span>
                        <div className="truncate text-xs text-muted">{r.sys.hint}</div>
                      </div>
                      {r.per > 0 && <span className="shrink-0 text-xs text-muted num">Total {usd(r.total)}</span>}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <StakeInput value={sysStakes[r.sys.key] ?? ""} onChange={(v) => setSysStakes((x) => ({ ...x, [r.sys.key]: v }))} label={`${r.sys.name} stake per bet`} />
                      <Returns value={r.returns} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <div className="sticky bottom-0 -mx-4 space-y-3 bg-stand px-4 pb-1 pt-3 shadow-[0_-12px_16px_-12px_rgba(10,14,19,0.9)]">
      <div className="space-y-1 border-t border-line pt-3 text-sm">
        <div className="flex justify-between text-muted">
          <span>Total stake</span>
          <span className="num text-chalk">{usd(totalStake)} mUSDC</span>
        </div>
        {accaPossible && accaAmount > 0 && (
          <div className="flex justify-between text-muted">
            <span>Accumulator returns</span>
            <span className="num font-semibold text-chalk">{usd(accaReturns)} mUSDC</span>
          </div>
        )}
        {sysRows
          .filter((r) => r.per > 0)
          .map((r) => (
            <div key={r.sys.key} className="flex justify-between text-muted">
              <span>{r.sys.name} returns if all win</span>
              <span className="num font-semibold text-chalk">{usd(r.returns)} mUSDC</span>
            </div>
          ))}
      </div>

      <div>
        <button
          onClick={placeAll}
          disabled={!signer || !!busy || betCount === 0 || totalStake > balance || accaBlocked || singleInvalid}
          className="h-12 w-full rounded-m bg-flare font-semibold text-night transition-transform active:scale-[0.99] disabled:bg-faint disabled:text-muted"
        >
          {busy ??
            (totalStake > balance
              ? "Not enough mUSDC"
              : betCount === 0
                ? "Enter a stake"
                : singleInvalid
                  ? `Singles: 1 to ${MAX_SINGLE_STAKE} mUSDC`
                : accaBlocked
                  ? "Getting locked odds"
                  : `Place ${betCount === 1 ? "bet" : `${betCount} bets`}: ${usd(totalStake)} mUSDC`)}
        </button>
        <p className="mt-1.5 text-center text-xs text-muted">Test money on Solana devnet. The house pays the network fee.</p>
      </div>
      </div>
      {error && (
        <p role="alert" className="rounded-s bg-faint p-3 text-sm">
          {error}
        </p>
      )}
      <Receipts receipts={receipts} />
    </div>
  );
}

function StakeInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="relative flex-1">
      <span className="sr-only">{label}</span>
      <input
        inputMode="decimal"
        placeholder="Stake"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
        className="num h-10 w-full rounded-s bg-night px-3 pr-16 text-right font-semibold outline-none ring-1 ring-line placeholder:font-normal placeholder:text-muted focus:ring-chalk"
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">mUSDC</span>
    </label>
  );
}

function Returns({ value }: { value: number }) {
  return (
    <div className="w-28 text-right text-xs text-muted">
      Returns
      <div className="num text-sm font-semibold text-chalk">{value > 0 ? usd(value) : "–"}</div>
    </div>
  );
}

function SingleLine({ s, stake, route, onStake, onRemove }: { s: Selection; stake: string; route?: SingleRoute; onStake: (v: string) => void; onRemove: () => void }) {
  const { state, showPct } = useApp();
  const m = findMarket(state, s.market)?.market;
  const amt = Number(stake) || 0;
  const r = route?.route ?? null;
  // routed price for this stake when we have one, else our market's price
  const odds = r ? r.odds : m ? decimalOdds(sidePrice(m, s.side)) : null;
  const ret = r ? amt * r.odds : m ? estimateReturn(m, s.side, amt) : 0;
  const unavailable = !m || m.status !== "open";
  return (
    <li className={`rounded-m p-3 ${m?.status === "suspended" ? "bg-card/15 ring-1 ring-card" : "bg-faint"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-medium">{s.label}</div>
          <div className="truncate text-xs text-muted">
            {s.fixtureName}
            {s.inPlay ? ". In play" : ""}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`num font-semibold ${m?.status === "suspended" ? "text-card" : ""}`}>{m?.status === "suspended" ? "Suspended" : unavailable ? "Closed" : fmtOdds(odds)}</span>
          {showPct && !unavailable && <span className="num text-xs text-muted">{fmtPct(odds)}</span>}
          <button onClick={onRemove} aria-label={`Remove ${s.label}`} className="grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-faint hover:text-chalk lg:h-8 lg:w-8">
            ×
          </button>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <StakeInput value={stake} onChange={onStake} label={`Stake on ${s.label}`} />
        <Returns value={unavailable ? 0 : ret} />
      </div>
      {r && !unavailable && <SourceTag tag={r.tag} best={r.best} depth={route?.depth ?? null} other={r.best === "polymarket" ? r.accanaOdds : r.polyOdds} />}
      {(Number(stake) > MAX_SINGLE_STAKE || (Number(stake) > 0 && Number(stake) < 1)) && (
        <p className="mt-2 text-xs">Single stakes go from 1 to {MAX_SINGLE_STAKE} mUSDC.</p>
      )}
    </li>
  );
}

function Receipts({ receipts }: { receipts: { id: string; title: string; detail: string; sig?: string; ok: boolean }[] }) {
  if (receipts.length === 0) return null;
  return (
    <ul className="space-y-1.5" aria-live="polite">
      {receipts.slice(0, 4).map((r) => (
        <li key={r.id} className={`settle rounded-m border-l-2 bg-faint px-3 py-2 text-sm ${r.ok ? "border-proof" : "border-line"}`}>
          <div className="font-medium">{r.title}</div>
          <div className="text-xs text-muted">
            {r.detail}
            {r.sig && (
              <>
                {" "}
                <a href={txUrl(r.sig)} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-chalk">
                  Transaction
                </a>
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** After a guest's first bet: nudge them to create an account (not a blocker). */
function SaveYourBets() {
  const { signer, me, setRegisterOpen } = useApp();
  const [hidden, setHidden] = useState(true);
  const key = signer ? `accana-nudge-dismissed:${signer.publicKey.toBase58()}` : "";
  useEffect(() => {
    if (key) setHidden(!!localStorage.getItem(key));
  }, [key]);
  if (hidden || !signer || signer.kind !== "guest" || !me || me.profile || (me.positions.length === 0 && me.accas.length === 0)) return null;
  return (
    <div className="rounded-m bg-night/50 p-4 ring-1 ring-line">
      <p className="font-medium">Save your bets</p>
      <p className="mt-1 text-sm text-muted">Create an account to keep a handle on the leaderboard, or connect Solflare or Phantom from the wallet menu. Guest bets stay yours either way.</p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => setRegisterOpen(true)} className="h-11 flex-1 rounded-m bg-chalk font-semibold text-night">
          Create account
        </button>
        <button
          onClick={() => {
            localStorage.setItem(key, "1");
            setHidden(true);
          }}
          className="h-11 rounded-m px-4 text-sm text-muted ring-1 ring-line hover:text-chalk"
        >
          Not now
        </button>
      </div>
    </div>
  );
}

/** Where a price comes from: our market, Polymarket's order book, or the better of both. */
export function SourceTag({ tag, best, depth, other }: { tag: string; best: "accana" | "polymarket"; depth: number | null; other?: number | null }) {
  const src = best === "polymarket" ? "Polymarket depth" : "Accana";
  const k = depth != null ? (depth >= 1000 ? `$${Math.round(depth / 1000)}k` : `$${depth}`) : null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
      <span className="rounded-full px-2 py-0.5 font-medium text-chalk ring-1 ring-line">{tag === "Best of both" ? `Best of both: ${src}` : tag}</span>
      {best === "polymarket" && k && <span className="num">{k} on Polymarket&apos;s book, odds locked</span>}
      {tag === "Best of both" && other != null && <span className="num">{best === "polymarket" ? "Accana" : "Polymarket"} {other.toFixed(2)}</span>}
    </p>
  );
}
