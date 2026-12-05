"use client";
import { useEffect, useState } from "react";
import type { HedgeDeskView } from "@/lib/state-types";
import { signAndSend } from "@/lib/client/api";
import { usd } from "@/lib/client/odds";
import { useApp } from "./store";

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className={`num mt-0.5 text-lead font-semibold ${tone}`}>{value}</div>
    </div>
  );
}

function PriceChart({ points }: { points: { epoch: number; price: number }[] }) {
  if (points.length < 2) return <p className="text-sm text-muted">The share price chart fills in after each daily epoch.</p>;
  const w = 320, h = 80;
  const ps = points.map((p) => p.price);
  const lo = Math.min(...ps), hi = Math.max(...ps);
  const span = hi - lo || 0.01;
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i / (points.length - 1)) * w},${h - ((p.price - lo) / span) * (h - 8) - 4}`).join(" ");
  const up = ps[ps.length - 1] >= ps[0];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-20 w-full" role="img" aria-label="Share price by epoch">
      <path d={d} fill="none" stroke={up ? "#2BD687" : "#F3EFE6"} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function House() {
  const { state, me, signer, pushReceipt, refreshMe } = useApp();
  const [amount, setAmount] = useState("100");
  const [shares, setShares] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const pool = state?.pool;
  if (!pool) return <div className="h-72 animate-pulse rounded-l bg-stand motion-reduce:animate-none" />;
  const lp = me?.lp;
  const nextEpoch = new Date((pool.lastEpochTs + pool.epochIntervalSecs) * 1000);
  const settledNeeded = pool.openMarkets > 0 || pool.openTickets > 0;

  const run = async (label: string, body: Parameters<typeof signAndSend>[1], ok: string) => {
    if (!signer) return;
    setBusy(label);
    try {
      const sig = await signAndSend(signer, body);
      pushReceipt({ title: ok, detail: "Converts at the next epoch", sig, ok: true });
      refreshMe();
    } catch (e) {
      pushReceipt({ title: "Not done", detail: (e as Error).message, ok: false });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <header className="space-y-2">
        <h1 className="font-display text-dl">Own the house</h1>
        <p className="max-w-prose text-muted">
          The community pool is the bookmaker. It provides the liquidity in every market (on PREDICT&apos;s pm-AMM, priced from Polymarket), backs every acca and pays every winner. Deposit test mUSDC for shares; the bookmaker&apos;s margin raises the share price.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-4 rounded-l bg-stand p-4 sm:grid-cols-4 sm:p-5">
        <Stat label="Pool value" value={`${usd(pool.equity, 0)}`} />
        <Stat label="Share price" value={pool.sharePrice.toFixed(4)} tone={pool.sharePrice >= 1 ? "text-proof" : ""} />
        <Stat label="First-loss reserve" value={usd(pool.reserve, 0)} />
        <Stat label="Backing open accas" value={usd(pool.liability, 0)} />
      </section>

      <section className="rounded-l bg-stand p-4 sm:p-5">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-display text-lead">Share price</h2>
          <span className="text-xs text-muted num">High-water mark {pool.hwm.toFixed(4)}</span>
        </div>
        <PriceChart points={[...pool.epochs.map((e) => ({ epoch: e.epoch, price: e.price }))]} />
        {pool.epochs.length > 0 && (
          <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-4">
            {pool.epochs.slice(-4).map((e) => (
              <li key={e.epoch} className="num">
                Epoch {e.epoch}: <span className={e.pnl > 0 ? "text-proof" : "text-chalk"}>{e.pnl >= 0 ? "+" : ""}{usd(e.pnl)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-l bg-stand p-4 sm:p-5">
          <h2 className="font-display text-lead">Your share</h2>
          {lp && (lp.shares > 0 || lp.pendingDeposit > 0 || lp.claimable > 0 || lp.pendingWithdrawShares > 0) ? (
            <dl className="mt-3 space-y-1.5 text-sm">
              <Row k="Shares" v={usd(lp.shares, 2)} />
              <Row k="Worth now" v={`${usd(lp.value)} mUSDC`} />
              {lp.pendingDeposit > 0 && <Row k="Deposit queued" v={`${usd(lp.pendingDeposit)} mUSDC`} />}
              {lp.pendingWithdrawShares > 0 && <Row k="Withdrawal queued" v={`${usd(lp.pendingWithdrawShares)} shares`} />}
              {lp.claimable > 0 && <Row k="Ready to collect" v={`${usd(lp.claimable)} mUSDC`} tone="text-proof" />}
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted">You don&apos;t own a share yet.</p>
          )}
          <div className="mt-4 flex gap-2">
            <label className="relative flex-1">
              <span className="sr-only">Deposit amount</span>
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} className="num h-11 w-full rounded-s bg-night px-3 pr-16 text-right font-semibold ring-1 ring-line outline-none focus:ring-chalk" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">mUSDC</span>
            </label>
            <button
              disabled={!!busy || !(Number(amount) > 0) || Number(amount) > (me?.usdc ?? 0)}
              onClick={() => run("Depositing", { kind: "lp_deposit", amount: Number(amount) }, `Deposit of ${amount} mUSDC queued`)}
              className="h-11 rounded-m bg-flare px-5 font-semibold text-night disabled:opacity-50"
            >
              {busy === "Depositing" ? "Depositing" : "Deposit"}
            </button>
          </div>
          {lp && lp.shares > 0 && (
            <div className="mt-2 flex gap-2">
              <label className="relative flex-1">
                <span className="sr-only">Shares to withdraw</span>
                <input inputMode="decimal" placeholder={usd(lp.shares, 2)} value={shares} onChange={(e) => setShares(e.target.value.replace(/[^0-9.]/g, ""))} className="num h-11 w-full rounded-s bg-night px-3 pr-16 text-right font-semibold ring-1 ring-line outline-none focus:ring-chalk" />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">shares</span>
              </label>
              <button
                disabled={!!busy || !(Number(shares) > 0) || Number(shares) > lp.shares}
                onClick={() => run("Withdrawing", { kind: "lp_withdraw", amount: Number(shares) }, `Withdrawal of ${shares} shares queued`)}
                className="h-11 rounded-m bg-faint px-5 font-semibold ring-1 ring-line disabled:opacity-50"
              >
                Withdraw
              </button>
            </div>
          )}
          {lp && lp.claimable > 0 && (
            <button onClick={() => run("Collecting", { kind: "lp_claim" }, `Collected ${usd(lp.claimable)} mUSDC`)} className="mt-2 h-11 w-full rounded-m bg-proof font-semibold text-night">
              Collect {usd(lp.claimable)} mUSDC
            </button>
          )}
        </div>

        <div className="rounded-l bg-stand p-4 text-sm sm:p-5">
          <h2 className="font-display text-lead">How the house works</h2>
          <ul className="mt-3 space-y-2.5 text-muted">
            <li><span className="text-chalk">Daily epoch at 06:00 CET.</span> Deposits and withdrawals convert at that day&apos;s share price, once every market and acca has settled, so nobody can jump in ahead of a known win.</li>
            <li><span className="text-chalk">Profit split 80 / 10 / 10.</span> 80% raises the share price, 10% tops up the first-loss reserve, 10% goes to the protocol, and only on profit above the previous best share price.</li>
            <li><span className="text-chalk">Losses hit the reserve first,</span> then the share price. A big daily drawdown pauses the house automatically.</li>
            <li><span className="text-chalk">Protected like a bookmaker:</span> every goal suspends in-play markets on-chain, in-play bets wait 5 seconds, and accas are capped as a share of the pool.</li>
          </ul>
          <p className="mt-3 text-xs text-muted num">
            {settledNeeded ? `Next epoch after ${pool.openMarkets} open markets and ${pool.openTickets} open accas settle` : `Next epoch from ${nextEpoch.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}`}
            . {pool.paused ? "The house is paused." : ""}
          </p>
        </div>
      </section>
      <LayOffDesk />
    </div>
  );
}

/**
 * The pool doesn't have to carry all the market-making risk: where its exposure to one outcome
 * passes the threshold, the hedger prices the offsetting order on Polymarket's live book.
 * Paper mode on devnet (nothing is traded); a real order would go via Jupiter Predict.
 */
function LayOffDesk() {
  const [desk, setDesk] = useState<HedgeDeskView | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/hedge", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => alive && j && setDesk(j))
        .catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  if (!desk) return null;
  const hedged = desk.rows.filter((r) => r.layOff);
  return (
    <section className="rounded-l bg-stand p-4 sm:p-5" aria-label="Lay-off desk">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lead">Lay-off desk</h2>
        <span className="rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-line">Paper mode</span>
      </div>
      <p className="mt-2 max-w-prose text-sm text-muted">
        The pool doesn&apos;t carry all the risk. When it would owe more than {desk.threshold} mUSDC on one outcome, the hedger prices the offsetting bet on Polymarket&apos;s live order book. On devnet it&apos;s recorded, not traded.
      </p>
      <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Open tickets</dt>
          <dd className="num text-lead font-semibold">{desk.openTickets}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Pool owes if they win</dt>
          <dd className="num text-lead font-semibold">{usd(desk.totalExposure, 0)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Laid off on Polymarket</dt>
          <dd className="num text-lead font-semibold">{usd(desk.layOffCost, 0)}</dd>
        </div>
      </dl>
      {desk.rows.length > 0 && (
        <ul className="mt-4 divide-y divide-line text-sm">
          {desk.rows.slice(0, 8).map((r) => (
            <li key={r.fixtureId + r.outcome} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate font-medium">{r.outcome}</div>
                <div className="truncate text-xs text-muted">
                  {r.fixture} · {r.tickets} ticket{r.tickets === 1 ? "" : "s"}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="num">Owes {usd(r.exposure)}</div>
                <div className="num text-xs text-muted">
                  {r.layOff?.cost != null
                    ? `Lay off ${usd(r.layOff.shares, 0)} shares @ ${r.layOff.avg?.toFixed(3)} = ${usd(r.layOff.cost)}`
                    : r.layOff
                      ? "Above limit; no Polymarket market: stays with the pool"
                      : "Within limit"}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {hedged.length === 0 && desk.rows.length > 0 && <p className="mt-2 text-xs text-muted">Nothing above the limit right now: the pool keeps all of it.</p>}
    </section>
  );
}

function Row({ k, v, tone = "" }: { k: string; v: string; tone?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{k}</dt>
      <dd className={`num font-medium ${tone}`}>{v}</dd>
    </div>
  );
}
