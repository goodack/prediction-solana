"use client";
import { useState } from "react";
import type { AccaView, PositionView } from "@/lib/state-types";
import { signAndSend } from "@/lib/client/api";
import { usd } from "@/lib/client/odds";
import { fmtPrice, usePriceFormat } from "@/lib/client/price-format";
import { Crest } from "./primitives";
import { useApp } from "./store";
import { windowRange } from "./fixture-utils";
import { ConnectAssistantRow } from "./connect-assistant";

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
    else if (kind?.startsWith("LW:")) pick = `${side === "yes" ? f?.home.short ?? "Home" : f?.away.short ?? "Away"} to win (in play${m?.live ? ` at ${m.live.home}-${m.live.away}` : ""})`;
    else if (kind?.startsWith("GW:") && m) pick = `${side === "yes" ? "Goal" : "No goal"} ${windowRange(m)}`;
    return { f, name, pick };
  };
}

function PositionRow({ p }: { p: PositionView }) {
  const { signer, pushReceipt, refreshMe } = useApp();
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
        {p.won === null && p.price != null && <div className="num text-xs text-muted">Worth {usd(p.shares * p.price)} now</div>}
      </div>
      {p.won === true && (
        <button onClick={collect} disabled={busy} className="h-9 rounded-s bg-proof px-3 text-sm font-semibold text-night disabled:opacity-60">
          {busy ? "Collecting" : "Collect"}
        </button>
      )}
    </li>
  );
}

function AccaCard({ a }: { a: AccaView }) {
  const pickOf = usePick();
  const fmt = usePriceFormat();
  const tone = a.status === "won" ? "text-proof" : a.status === "lost" ? "text-muted" : "text-chalk";
  return (
    <li className="rounded-m bg-stand p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-lead">{a.legs.length}-leg acca</span>
        <span className={`num text-sm font-semibold ${tone}`}>
          {a.status === "won" ? `Won ${usd(a.payout)}` : a.status === "lost" ? "Lost" : `Returns ${usd(a.payout)}`}
        </span>
      </div>
      <div className="num mt-0.5 text-xs text-muted">
        {usd(a.stake)} mUSDC at {fmtPrice(a.odds, fmt)}, {fmt === "odds" ? "odds" : "price"} locked
        {a.status === "won" && ", paid to your wallet"}
      </div>
      <ol className="mt-2 space-y-1">
        {a.legs.map((l) => {
          const { name, pick } = pickOf(l.fixtureId, l.kind, l.side === 1 ? "yes" : "no");
          return (
            <li key={l.market} className={`flex items-center gap-2 rounded-s px-2 py-1.5 text-sm ${l.result === "won" ? "settle" : ""}`}>
              <span
                aria-label={l.result}
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${l.result === "won" ? "pop bg-proof" : l.result === "lost" ? "bg-muted" : "border border-muted"}`}
              />
              <span className="min-w-0 flex-1 truncate">{pick}</span>
              <span className="truncate text-xs text-muted">{name}</span>
            </li>
          );
        })}
      </ol>
    </li>
  );
}

export function MyBets() {
  const { me, signer } = useApp();
  if (!me) return <div className="h-40 animate-pulse rounded-l bg-stand motion-reduce:animate-none" />;
  const open = me.positions.filter((p) => p.won === null);
  const toCollect = me.positions.filter((p) => p.won === true);
  const settled = me.positions.filter((p) => p.won === false);
  const openAccas = me.accas.filter((a) => a.status === "open");
  const doneAccas = me.accas.filter((a) => a.status !== "open");
  const empty = me.positions.length === 0 && me.accas.length === 0;
  return (
    <div className="space-y-6">
      <h1 className="font-display text-dm">My picks</h1>
      <ConnectAssistantRow />
      {empty && <p className="rounded-m bg-stand p-4 text-muted">No picks yet. Back a price on any match to get started.</p>}
      {toCollect.length > 0 && <Group title="Ready to collect">{toCollect.map((p) => <PositionRow key={p.market + p.side} p={p} />)}</Group>}
      {(open.length > 0 || openAccas.length > 0) && (
        <Group title="Open">
          {openAccas.map((a) => <AccaCard key={a.address} a={a} />)}
          {open.map((p) => <PositionRow key={p.market + p.side} p={p} />)}
        </Group>
      )}
      {(settled.length > 0 || doneAccas.length > 0) && (
        <Group title="Settled">
          {doneAccas.map((a) => <AccaCard key={a.address} a={a} />)}
          {settled.map((p) => <PositionRow key={p.market + p.side} p={p} />)}
        </Group>
      )}
      {signer && (
        <p className="text-xs text-muted">
          Wallet {signer.publicKey.toBase58().slice(0, 4)}…{signer.publicKey.toBase58().slice(-4)} on devnet.{" "}
          <a className="underline decoration-line underline-offset-2 hover:text-chalk" href={`https://solscan.io/account/${signer.publicKey.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">
            See every pick on-chain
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
