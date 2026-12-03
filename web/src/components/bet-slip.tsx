"use client";
import { useEffect, useMemo, useState } from "react";
import type { AccaQuote } from "@/lib/pricing/acca";
import { quoteAcca, signAndSend, txUrl } from "@/lib/client/api";
import { decimalOdds, estimateReturn, fmtOdds, sidePrice, usd } from "@/lib/client/odds";
import { findMarket, useApp, type Selection } from "./store";

const DEFAULT_STAKE = 5;

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function BetSlip({ onDone }: { onDone?: () => void }) {
  const { selections, state, me, burner, removeSelection, clearSelections, pushReceipt, refreshMe, receipts } = useApp();
  const [mode, setMode] = useState<"singles" | "acca">("singles");
  const [stakes, setStakes] = useState<Record<string, string>>({});
  const [accaStake, setAccaStake] = useState("5");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const accaLegs = useMemo(() => selections.filter((s) => !s.inPlay), [selections]);
  const accaProblem = useMemo(() => {
    if (accaLegs.length < 2) return "Add selections from at least two matches to build an acca.";
    if (accaLegs.length > 5) return "An acca can have up to five legs.";
    if (new Set(accaLegs.map((l) => l.fixtureId)).size !== accaLegs.length) return "Two picks from the same match can't go in one acca.";
    if (accaLegs.length !== selections.length) return "In-play windows can't go in an acca; they'll be left out.";
    return null;
  }, [accaLegs, selections.length]);
  const accaReady = accaLegs.length >= 2 && accaLegs.length <= 5 && new Set(accaLegs.map((l) => l.fixtureId)).size === accaLegs.length;

  useEffect(() => {
    if (!accaReady && mode === "acca") setMode("singles");
  }, [accaReady, mode]);

  if (selections.length === 0) {
    return (
      <div className="space-y-4">
        <p className="rounded-m bg-faint p-4 text-sm text-muted">Tap a price to add it here. Pick two or more matches to build an acca with locked odds.</p>
        <Receipts receipts={receipts} />
      </div>
    );
  }

  const balance = me?.usdc ?? 0;

  const placeSingles = async () => {
    if (!burner) return;
    setError(null);
    for (const s of selections) {
      const stake = Number(stakes[s.id] ?? DEFAULT_STAKE);
      if (!(stake > 0)) continue;
      setBusy(s.inPlay ? `Holding ${s.label} for the 5 s bet delay` : `Placing ${s.label}`);
      try {
        const sig = await signAndSend(burner, { kind: "single", market: s.market, side: s.side, amount: stake });
        pushReceipt({ title: `Bet placed: ${s.label}`, detail: `${usd(stake)} mUSDC on ${s.fixtureName}`, sig, ok: true });
        removeSelection(s.id);
      } catch (e) {
        const msg = (e as Error).message;
        setError(`${s.label}: ${msg}`);
        pushReceipt({ title: `Not placed: ${s.label}`, detail: msg, ok: false });
      }
    }
    setBusy(null);
    refreshMe();
    onDone?.();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div role="tablist" className="flex rounded-full bg-faint p-1 text-sm">
          {(["singles", "acca"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              disabled={m === "acca" && !accaReady}
              onClick={() => setMode(m)}
              className={`rounded-full px-4 py-1.5 font-medium transition-colors ${mode === m ? "bg-chalk text-night" : "text-muted hover:text-chalk disabled:opacity-40 disabled:hover:text-muted"}`}
            >
              {m === "singles" ? `Singles (${selections.length})` : `Acca${accaReady ? ` (${accaLegs.length})` : ""}`}
            </button>
          ))}
        </div>
        <button onClick={clearSelections} className="text-sm text-muted hover:text-chalk">
          Clear
        </button>
      </div>

      {mode === "singles" ? (
        <>
          <ul className="space-y-2">
            {selections.map((s) => (
              <SingleLine key={s.id} s={s} stake={stakes[s.id] ?? String(DEFAULT_STAKE)} onStake={(v) => setStakes((x) => ({ ...x, [s.id]: v }))} onRemove={() => removeSelection(s.id)} />
            ))}
          </ul>
          {accaProblem && selections.length > 1 && <p className="text-xs text-muted">{accaProblem}</p>}
          <PlaceButton
            busy={busy}
            disabled={!burner || !!busy}
            onClick={placeSingles}
            label={`Place ${selections.length === 1 ? "bet" : `${selections.length} bets`}`}
            total={selections.reduce((a, s) => a + Number(stakes[s.id] ?? DEFAULT_STAKE), 0)}
            balance={balance}
          />
        </>
      ) : (
        <AccaBuilder legs={accaLegs} stake={accaStake} setStake={setAccaStake} balance={balance} onPlaced={() => { accaLegs.forEach((l) => removeSelection(l.id)); onDone?.(); }} setError={setError} />
      )}
      {error && <p role="alert" className="rounded-s bg-faint p-3 text-sm">{error}</p>}
      <Receipts receipts={receipts} />
      {!state && null}
    </div>
  );
}

function SingleLine({ s, stake, onStake, onRemove }: { s: Selection; stake: string; onStake: (v: string) => void; onRemove: () => void }) {
  const { state } = useApp();
  const hit = findMarket(state, s.market);
  const m = hit?.market;
  const odds = m ? decimalOdds(sidePrice(m, s.side)) : null;
  const ret = m ? estimateReturn(m, s.side, Number(stake) || 0) : 0;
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
          <button onClick={onRemove} aria-label={`Remove ${s.label}`} className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-faint hover:text-chalk">
            ×
          </button>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Stake</span>
          <input
            inputMode="decimal"
            value={stake}
            onChange={(e) => onStake(e.target.value.replace(/[^0-9.]/g, ""))}
            className="num h-10 w-full rounded-s bg-night px-3 pr-16 text-right font-semibold outline-none ring-1 ring-line focus:ring-chalk"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">mUSDC</span>
        </label>
        <div className="w-28 text-right text-xs text-muted">
          Returns
          <div className="num text-sm font-semibold text-chalk">{unavailable ? "–" : usd(ret)}</div>
        </div>
      </div>
    </li>
  );
}

function PlaceButton({ busy, disabled, onClick, label, total, balance }: { busy: string | null; disabled: boolean; onClick: () => void; label: string; total: number; balance: number }) {
  const short = total > balance;
  return (
    <div>
      <button
        onClick={onClick}
        disabled={disabled || short || total <= 0}
        className="h-12 w-full rounded-m bg-flare font-semibold text-night transition-transform active:scale-[0.99] disabled:opacity-50"
      >
        {busy ?? (short ? "Not enough mUSDC" : `${label}: ${usd(total)} mUSDC`)}
      </button>
      <p className="mt-1.5 text-center text-xs text-muted">Test money on Solana devnet. The house pays the network fee.</p>
    </div>
  );
}

function AccaBuilder({
  legs,
  stake,
  setStake,
  balance,
  onPlaced,
  setError,
}: {
  legs: Selection[];
  stake: string;
  setStake: (v: string) => void;
  balance: number;
  onPlaced: () => void;
  setError: (e: string | null) => void;
}) {
  const { burner, state, pushReceipt, refreshMe } = useApp();
  const [quote, setQuote] = useState<{ quote: AccaQuote; sig: string } | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const now = useNow();
  const key = legs.map((l) => l.id).join(",") + "|" + stake;

  useEffect(() => {
    if (!burner) return;
    const amt = Number(stake);
    if (!(amt > 0)) return;
    let alive = true;
    setQuoting(true);
    const t = setTimeout(async () => {
      try {
        const q = await quoteAcca(burner.publicKey.toBase58(), legs.map((l) => ({ market: l.market, side: l.side === "yes" ? 1 : 2 })), amt);
        if (alive) {
          setQuote(q);
          setError(null);
        }
      } catch (e) {
        if (alive) {
          setQuote(null);
          setError((e as Error).message);
        }
      } finally {
        if (alive) setQuoting(false);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // re-quote when legs/stake change or the quote expires
  }, [key, burner, quote === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const secsLeft = quote ? Math.max(0, quote.quote.expiry - Math.floor(now / 1000)) : 0;
  useEffect(() => {
    if (quote && secsLeft === 0 && !busy) setQuote(null); // triggers a fresh quote
  }, [secsLeft, quote, busy]);

  const place = async () => {
    if (!burner || !quote) return;
    setBusy("Locking your odds on-chain");
    setError(null);
    try {
      const sig = await signAndSend(burner, { kind: "acca", quote: quote.quote, sig: quote.sig });
      pushReceipt({ title: `Acca placed at ${quote.quote.offeredDecimal.toFixed(2)}`, detail: `${legs.length} legs, ${usd(quote.quote.stake / 1e6)} mUSDC to return ${usd(quote.quote.payout / 1e6)}`, sig, ok: true });
      onPlaced();
      refreshMe();
    } catch (e) {
      setError((e as Error).message);
      setQuote(null);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      <ol className="space-y-1.5">
        {legs.map((l, i) => {
          const m = findMarket(state, l.market)?.market;
          return (
            <li key={l.id} className="flex items-center gap-3 rounded-m bg-faint px-3 py-2.5">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line text-xs text-muted num">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{l.label}</div>
                <div className="truncate text-xs text-muted">{l.fixtureName}</div>
              </div>
              <span className="num text-sm text-muted">{m ? fmtOdds(decimalOdds(sidePrice(m, l.side))) : "–"}</span>
            </li>
          );
        })}
      </ol>
      <div className="rounded-m bg-night/50 p-3 ring-1 ring-line">
        <div className="flex items-center gap-3">
          <label className="relative flex-1">
            <span className="sr-only">Acca stake</span>
            <input
              inputMode="decimal"
              value={stake}
              onChange={(e) => {
                setStake(e.target.value.replace(/[^0-9.]/g, ""));
                setQuote(null);
              }}
              className="num h-11 w-full rounded-s bg-night px-3 pr-16 text-right font-semibold outline-none ring-1 ring-line focus:ring-chalk"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">mUSDC</span>
          </label>
          <div className="text-right">
            <div className="text-xs text-muted">Locked odds</div>
            <div className="font-display num text-h">{quote ? quote.quote.offeredDecimal.toFixed(2) : quoting ? "…" : "–"}</div>
          </div>
        </div>
        {quote && (
          <div className="mt-2 flex items-center justify-between text-xs text-muted">
            <span>
              Returns <span className="num font-semibold text-chalk">{usd(quote.quote.payout / 1e6)}</span> if every leg wins
            </span>
            <span className="num">Held for {secsLeft}s</span>
          </div>
        )}
      </div>
      <PlaceButton busy={busy} disabled={!quote || !!busy} onClick={place} label={quote ? `Place acca at ${quote.quote.offeredDecimal.toFixed(2)}` : "Getting odds"} total={Number(stake) || 0} balance={balance} />
      <p className="text-xs text-muted">5% margin per leg. The pool backs the full payout on-chain the moment you place.</p>
    </div>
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
