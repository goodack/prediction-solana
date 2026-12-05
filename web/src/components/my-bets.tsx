"use client";
import { useEffect, useState } from "react";
import type { AccaView, CashOutView, MeView, PositionView } from "@/lib/state-types";
import type { AppSigner } from "@/lib/client/signer";
import { signAndSend } from "@/lib/client/api";
import { usd } from "@/lib/client/odds";
import { Crest } from "./primitives";
import { useApp } from "./store";
import { windowRange } from "./fixture-utils";

function usePick() {
  const { state } = useApp();
  return (fixtureId: string | undefined, kind: string | undefined, side: "yes" | "no") => {
    const f = state?.fixtures.find((x) => x.id === fixtureId);
    const m = f?.markets.find((x) => x.kind === kind);
    const name = f ? `${f.home.short} v ${f.away.short}` : "Match";
    let pick = kind ?? "";
    if (kind === "1X2:H") pick = f?.home.short ?? "Home";
    else if (kind === "1X2:A") pick = f?.away.short ?? "Away";
    else if (kind === "1X2:D") pick = "Draw";
    else if (kind === "OU25") pick = side === "yes" ? "Over 2.5 goals" : "Under 2.5 goals";
    else if (kind === "ML:H") pick = f?.home.short ?? "Home";
    else if (kind === "ML:A") pick = f?.away.short ?? "Away";
    else if (kind === "TOT") pick = `${side === "yes" ? "Over" : "Under"} ${m?.label ?? ""}`;
    else if (kind?.startsWith("GW:") && m) pick = `${side === "yes" ? "Goal" : "No goal"} ${windowRange(m)}`;
    return { f, name, pick };
  };
}

/** Singles leave the wallet when cashed out, so remember them here to keep them under Settled. */
interface CashedSingle {
  market: string;
  side: "yes" | "no";
  fixtureId: string;
  kind: string;
  value: number;
  sig: string;
  at: number;
}
const cashedKey = (wallet: string) => `accana-cashed-singles:${wallet}`;
function loadCashed(wallet: string): CashedSingle[] {
  try {
    return JSON.parse(localStorage.getItem(cashedKey(wallet)) ?? "[]");
  } catch {
    return [];
  }
}
function rememberCashed(wallet: string, c: CashedSingle) {
  const xs = [c, ...loadCashed(wallet)].slice(0, 50);
  localStorage.setItem(cashedKey(wallet), JSON.stringify(xs));
  window.dispatchEvent(new Event("accana-cashed"));
}

function CashedSingleRow({ c }: { c: CashedSingle }) {
  const pickOf = usePick();
  const { f, name, pick } = pickOf(c.fixtureId, c.kind, c.side);
  return (
    <li className="flex items-center gap-3 rounded-m bg-stand px-3 py-3">
      {f && <Crest src={f.home.logo} alt={f.home.short} size={22} />}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{pick}</div>
        <div className="truncate text-xs text-muted">{name}</div>
      </div>
      <div className="num text-sm font-semibold">Cashed out {usd(c.value)}</div>
    </li>
  );
}

/**
 * "Cash out 7.40" → tap again to confirm (4 s) → relayed (in play: through the 5 s delay).
 * Shows why when a bet can't be cashed out right now.
 */
function CashOutButton({ co, label, onCashOut }: { co?: CashOutView; label: string; onCashOut: (value: number) => Promise<void> }) {
  const [armed, setArmed] = useState(false);
  const [armedAt, setArmedAt] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4_000);
    return () => clearTimeout(t);
  }, [armed]);
  if (!co) return null;
  if (!co.available) return <span className="text-xs text-muted">{co.reason === "Suspended" ? "Cash out suspended" : co.reason}</span>;
  const go = async () => {
    if (!armed) {
      setArmedAt(Date.now());
      return setArmed(true);
    }
    // a double click/tap must not confirm: the second press has to be deliberate
    if (Date.now() - armedAt < 450) return;
    setBusy(true);
    try {
      await onCashOut(co.value);
    } finally {
      setBusy(false);
      setArmed(false);
    }
  };
  return (
    <button
      onClick={go}
      disabled={busy}
      aria-label={armed ? `Confirm cash out of ${label} for ${usd(co.value)} mUSDC` : `Cash out ${label} for ${usd(co.value)} mUSDC`}
      className={`num h-11 shrink-0 rounded-s px-3 text-sm font-semibold transition-colors disabled:opacity-60 lg:h-9 ${armed || busy ? "bg-flare text-night" : "text-flare ring-1 ring-flare hover:bg-flare/10"}`}
    >
      {busy ? (co.inPlay ? "Checking…" : co.refund ? "Refunding" : "Cashing out") : armed ? `Confirm ${usd(co.value)}` : co.refund ? `Claim refund ${usd(co.value)}` : `Cash out ${usd(co.value)}`}
    </button>
  );
}

function PositionRow({ p, as }: { p: PositionView; as?: AppSigner }) {
  const { signer: active, pushReceipt, refreshMe } = useApp();
  const signer = as ?? active;
  const pickOf = usePick();
  const { f, name, pick } = pickOf(p.fixtureId, p.kind, p.side);
  const [busy, setBusy] = useState(false);
  const collect = async () => {
    if (!signer) return;
    setBusy(true);
    try {
      const sig = await signAndSend(signer, { kind: "claim", market: p.market });
      pushReceipt({ title: `Collected ${usd(p.shares)} mUSDC`, detail: `${pick}, ${name}`, sig, ok: true });
      refreshMe();
    } catch (e) {
      pushReceipt({ title: "Couldn't collect", detail: (e as Error).message, ok: false });
    } finally {
      setBusy(false);
    }
  };
  const cashOut = async (expect: number) => {
    if (!signer) return;
    try {
      const sig = await signAndSend(signer, { kind: "cashout_single", market: p.market, side: p.side, expect });
      pushReceipt({ title: `Cashed out ${usd(expect)} mUSDC`, detail: `${pick}, ${name}`, sig, ok: true });
      rememberCashed(signer.publicKey.toBase58(), { market: p.market, side: p.side, fixtureId: p.fixtureId, kind: p.kind, value: expect, sig, at: Date.now() });
      refreshMe();
    } catch (e) {
      pushReceipt({ title: "Couldn't cash out", detail: (e as Error).message, ok: false });
    }
  };
  const tone = p.won === true ? "text-proof" : p.won === false ? "text-muted" : p.status === "suspended" ? "text-card" : "text-chalk";
  return (
    <li className={`flex items-center gap-3 rounded-m bg-stand px-3 py-3 ${p.won ? "settle" : ""}`}>
      {f && <Crest src={f.home.logo} alt={f.home.short} size={22} />}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{pick}</div>
        <div className="truncate text-xs text-muted">{name}</div>
      </div>
      <div className="text-right">
        <div className={`num text-sm font-semibold ${tone}`}>
          {p.won === true ? `Won ${usd(p.shares)}` : p.won === false ? "Lost" : p.status === "suspended" ? "Suspended" : `Pays ${usd(p.shares)}`}
        </div>
        {p.won === null && p.cashOut && !p.cashOut.available && p.cashOut.reason !== "Suspended" && <div className="text-xs text-muted">{p.cashOut.reason}</div>}
      </div>
      {p.won === true && (
        <button onClick={collect} disabled={busy} className="h-9 rounded-s bg-proof px-3 text-sm font-semibold text-night disabled:opacity-60">
          {busy ? "Collecting" : "Collect"}
        </button>
      )}
      {p.won === null && p.cashOut?.available && <CashOutButton co={p.cashOut} label={pick} onCashOut={cashOut} />}
    </li>
  );
}

/** Share a ticket: the phone's share sheet, else copy the link (the link unfurls as a Blink). */
function ShareButton({ address, label }: { address: string; label: string }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/b/${address}`;
    try {
      if (navigator.share) await navigator.share({ title: `My ${label} on Accana`, url });
      else {
        await navigator.clipboard.writeText(url);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }
    } catch {
      /* dismissed */
    }
  };
  return (
    <button onClick={share} className="h-11 rounded-s px-3 text-sm text-muted ring-1 ring-line hover:text-chalk lg:h-9">
      {done ? "Link copied" : "Share"}
    </button>
  );
}

function AccaCard({ a, as }: { a: AccaView; as?: AppSigner }) {
  const pickOf = usePick();
  const { signer: active, pushReceipt, refreshMe } = useApp();
  const signer = as ?? active;
  const tone = a.status === "won" ? "text-proof" : a.status === "lost" ? "text-muted" : "text-chalk";
  const cashOut = async (expect: number) => {
    if (!signer) return;
    try {
      const sig = await signAndSend(signer, { kind: "cashout_acca", acca: a.address, expect });
      pushReceipt({ title: `Cashed out ${usd(expect)} mUSDC`, detail: a.legs.length === 1 ? "Locked-odds single" : `${a.legs.length}-leg acca`, sig, ok: true });
      refreshMe();
    } catch (e) {
      pushReceipt({ title: "Couldn't cash out", detail: (e as Error).message, ok: false });
    }
  };
  return (
    <li className="rounded-m bg-stand p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className="font-display text-lead">{a.legs.length === 1 ? "Single" : `${a.legs.length}-leg acca`}</span>
          {a.legs.length === 1 && <span className="rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-line">Polymarket depth</span>}
        </span>
        <span className={`num text-sm font-semibold ${tone}`}>
          {a.status === "won"
            ? `Won ${usd(a.payout)}`
            : a.status === "lost"
              ? "Lost"
              : a.status === "cashed_out"
                ? `Cashed out ${usd(a.cashedOut ?? 0)}`
                : `Returns ${usd(a.payout)}`}
        </span>
      </div>
      <div className="num mt-0.5 text-xs text-muted">
        {usd(a.stake)} mUSDC at {a.odds.toFixed(2)}, odds locked
        {a.status === "won" && ", paid to your wallet"}
        {a.status === "cashed_out" && `, would have returned ${usd(a.payout)}`}
      </div>
      <ol className="mt-2 space-y-1">
        {a.legs.map((l) => {
          const { name, pick } = pickOf(l.fixtureId, l.kind, l.side === 1 ? "yes" : "no");
          return (
            <li key={l.market} className={`flex items-center gap-2 rounded-s px-2 py-1.5 text-sm ${l.result === "won" ? "settle" : ""}`}>
              <span
                aria-label={l.result}
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${l.result === "won" ? "pop bg-proof" : l.result === "lost" ? "bg-muted" : l.result === "void" ? "border border-dashed border-muted" : "border border-muted"}`}
              />
              <span className={`min-w-0 flex-1 truncate ${l.result === "void" ? "text-muted line-through" : ""}`}>{l.result === "void" && l.kind === "OU25" ? "Over/under 2.5" : pick}</span>
              {l.result === "void" && <span className="text-xs text-muted">Void, postponed</span>}
              <span className="truncate text-xs text-muted">{name}</span>
            </li>
          );
        })}
      </ol>
      <div className="mt-2 flex items-center justify-end gap-3 border-t border-line pt-2">
        <ShareButton address={a.address} label={a.legs.length === 1 ? "bet" : "acca"} />
        {a.status === "open" &&
          a.cashOut &&
          (a.cashOut.available ? <CashOutButton co={a.cashOut} label={a.legs.length === 1 ? "single" : `${a.legs.length}-leg acca`} onCashOut={cashOut} /> : <span className="text-xs text-muted">Cash out: {a.cashOut.reason.toLowerCase()}</span>)}
      </div>
    </li>
  );
}

/** One wallet's bets: collect, open (with cash out), settled. `as` signs for a wallet other than the active one. */
function BetsBody({ me, as, cashed }: { me: MeView; as?: AppSigner; cashed: CashedSingle[] }) {
  const open = me.positions.filter((p) => p.won === null);
  const toCollect = me.positions.filter((p) => p.won === true);
  const settled = me.positions.filter((p) => p.won === false);
  const openAccas = me.accas.filter((a) => a.status === "open");
  const doneAccas = me.accas.filter((a) => a.status !== "open");
  return (
    <>
      {toCollect.length > 0 && <Group title="Ready to collect">{toCollect.map((p) => <PositionRow key={p.market + p.side} p={p} as={as} />)}</Group>}
      {(open.length > 0 || openAccas.length > 0) && (
        <Group title="Open">
          {openAccas.map((a) => <AccaCard key={a.address} a={a} as={as} />)}
          {open.map((p) => <PositionRow key={p.market + p.side} p={p} as={as} />)}
        </Group>
      )}
      {(settled.length > 0 || doneAccas.length > 0 || cashed.length > 0) && (
        <Group title="Settled">
          {cashed.map((c) => <CashedSingleRow key={c.sig} c={c} />)}
          {doneAccas.map((a) => <AccaCard key={a.address} a={a} as={as} />)}
          {settled.map((p) => <PositionRow key={p.market + p.side} p={p} as={as} />)}
        </Group>
      )}
    </>
  );
}

function useCashed(wallet: string | undefined) {
  const [cashed, setCashed] = useState<CashedSingle[]>([]);
  useEffect(() => {
    if (!wallet) return;
    const load = () => setCashed(loadCashed(wallet));
    load();
    window.addEventListener("accana-cashed", load);
    return () => window.removeEventListener("accana-cashed", load);
  }, [wallet]);
  return cashed;
}

/**
 * Bets placed as a guest before connecting a wallet stay with the guest key (acca tickets can't
 * change owner), so they're shown here, still actionable, and the guest's test mUSDC can move across.
 */
function GuestBets() {
  const { guest, signer, pushReceipt, refreshMe } = useApp();
  const [gme, setGme] = useState<MeView | null>(null);
  const [busy, setBusy] = useState(false);
  const cashed = useCashed(guest?.publicKey.toBase58());
  const connected = signer?.kind === "wallet" ? signer : null;
  useEffect(() => {
    if (!guest || !connected) return;
    let alive = true;
    const load = () =>
      fetch(`/api/me?w=${guest.publicKey.toBase58()}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => alive && j && setGme(j))
        .catch(() => {});
    load();
    const t = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [guest, connected]);
  if (!guest || !connected || !gme) return null;
  const hasBets = gme.positions.length > 0 || gme.accas.length > 0 || cashed.length > 0;
  if (!hasBets && gme.usdc < 0.01) return null;
  const move = async () => {
    setBusy(true);
    try {
      const sig = await signAndSend(guest, { kind: "sweep", to: connected.publicKey.toBase58() });
      pushReceipt({ title: `Moved ${usd(gme.usdc)} mUSDC to ${connected.label}`, detail: "From your guest wallet in this browser", sig, ok: true });
      setGme({ ...gme, usdc: 0 });
      refreshMe();
    } catch (e) {
      pushReceipt({ title: "Couldn't move the test money", detail: (e as Error).message, ok: false });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-4 rounded-l bg-stand/50 p-4 ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lead">Your guest bets</h2>
          <p className="text-xs text-muted">Placed in this browser before you connected {connected.label}. They stay with the guest wallet and settle as normal.</p>
        </div>
        {gme.usdc >= 0.01 && (
          <button onClick={move} disabled={busy} className="num h-11 rounded-m bg-chalk px-4 text-sm font-semibold text-night disabled:opacity-60">
            {busy ? "Moving…" : `Move ${usd(gme.usdc)} mUSDC to ${connected.label}`}
          </button>
        )}
      </div>
      {hasBets && <BetsBody me={gme} as={guest} cashed={cashed} />}
    </section>
  );
}

export function MyBets() {
  const { me, signer } = useApp();
  const cashed = useCashed(signer?.publicKey.toBase58());
  if (!me) return <div className="h-40 animate-pulse rounded-l bg-stand motion-reduce:animate-none" />;
  const empty = me.positions.length === 0 && me.accas.length === 0 && cashed.length === 0;
  return (
    <div className="space-y-6">
      <h1 className="font-display text-dm">My bets</h1>
      {empty && <p className="rounded-m bg-stand p-4 text-muted">{signer?.kind === "wallet" ? `No bets with ${signer.label} yet.` : "No bets yet."} Pick a price on any match to get started.</p>}
      <BetsBody me={me} cashed={cashed} />
      <GuestBets />
      {signer && (
        <p className="text-xs text-muted">
          {signer.label} {signer.publicKey.toBase58().slice(0, 4)}…{signer.publicKey.toBase58().slice(-4)} on devnet.{" "}
          <a className="underline decoration-line underline-offset-2 hover:text-chalk" href={`https://solscan.io/account/${signer.publicKey.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">
            See every bet on-chain
          </a>
        </p>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-medium text-muted">{title}</h2>
      <ul className="space-y-2">{children}</ul>
    </section>
  );
}
