"use client";
import { useEffect, useRef, useState } from "react";
import { usd } from "@/lib/client/odds";
import { exportBurner } from "@/lib/client/wallet";
import { installedWallets, mobileWalletLinks, onWalletsChange } from "@/lib/client/signer";
import { BetSlip, FOLD_NAMES, indicativeOdds } from "./bet-slip";
import { FixtureList } from "./fixture-list";
import { House } from "./house";
import { MatchCentre } from "./match-centre";
import { MyBets } from "./my-bets";
import { LiveScores } from "./live-scores";
import { Search } from "./search";
import { AppProvider, useApp, type View } from "./store";
import { Register } from "./register";

const TABS: { tab: View["tab"]; label: string; short?: string }[] = [
  { tab: "match", label: "Matchday" },
  { tab: "live", label: "Live" },
  { tab: "bets", label: "My bets" },
  { tab: "house", label: "Own the house", short: "House" },
];

/** Wallets this browser can connect (Solflare first); re-lists when an extension registers late. */
function useInstalledWallets() {
  const [ws, setWs] = useState<ReturnType<typeof installedWallets>>([]);
  useEffect(() => {
    const load = () => setWs(installedWallets());
    load();
    return onWalletsChange(load);
  }, []);
  return ws;
}

const INSTALL = [
  { name: "Solflare", href: "https://solflare.com/download" },
  { name: "Phantom", href: "https://phantom.com/download" },
  { name: "Backpack", href: "https://backpack.app/download" },
];

function ConnectWallet() {
  const { connect } = useApp();
  const wallets = useInstalledWallets();
  const [busy, setBusy] = useState<string | null>(null);
  const phone = typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent);
  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs font-medium text-muted">Use your own wallet</p>
      {wallets.map((w) => (
        <button
          key={w.name}
          onClick={async () => {
            setBusy(w.name);
            await connect(w);
            setBusy(null);
          }}
          disabled={!!busy}
          className="flex h-11 w-full items-center gap-3 rounded-m bg-faint px-3 text-left ring-1 ring-line hover:ring-chalk/40 disabled:opacity-60"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={w.icon} alt="" width={22} height={22} className="rounded-s" />
          <span className="flex-1 font-medium">{busy === w.name ? `Connecting ${w.name}…` : `Connect ${w.name}`}</span>
        </button>
      ))}
      {wallets.length === 0 &&
        (phone ? (
          <div className="grid grid-cols-2 gap-2">
            {mobileWalletLinks(window.location.href).map((l) => (
              <a key={l.name} href={l.href} className="grid h-11 place-items-center rounded-m bg-faint font-medium ring-1 ring-line">
                Open in {l.name}
              </a>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted">
            No wallet found in this browser. Get{" "}
            {INSTALL.map((l, i) => (
              <span key={l.name}>
                <a className="underline decoration-line underline-offset-2 hover:text-chalk" href={l.href} target="_blank" rel="noreferrer">
                  {l.name}
                </a>
                {i < INSTALL.length - 2 ? ", " : i === INSTALL.length - 2 ? " or " : ""}
              </span>
            ))}
            . No crypto yet? Solflare lets you create one with Google or Apple.
          </p>
        ))}
      <p className="text-xs text-muted">Accana runs on Solana devnet. If your wallet warns it can&apos;t preview a transaction, switch it to devnet; signing still works and the house pays the fee.</p>
    </div>
  );
}

function Wallet() {
  const { me, signer, topUp, funding, showPct, setShowPct, disconnect, setRegisterOpen } = useApp();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // close on Esc or a tap outside
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const click = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", click);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", click);
    };
  }, [open]);
  const short = signer ? `${signer.publicKey.toBase58().slice(0, 4)}…${signer.publicKey.toBase58().slice(-4)}` : "";
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex h-11 items-center gap-2 rounded-full bg-stand pl-4 pr-3 text-sm ring-1 ring-line hover:ring-chalk/40 lg:h-10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {signer?.icon && <img src={signer.icon} alt={signer.label} width={18} height={18} className="rounded-s" />}
        {me?.profile && <span className="hidden font-medium lg:inline">@{me.profile.handle}</span>}
        <span className="num font-semibold">{me ? usd(me.usdc) : "–"}</span>
        <span className="text-muted max-[359px]:hidden">mUSDC</span>
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-[70] max-h-[80vh] w-80 overflow-y-auto rounded-l bg-stand p-4 text-sm shadow-2xl ring-1 ring-line">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {signer?.icon && <img src={signer.icon} alt="" width={22} height={22} className="rounded-s" />}
            <div className="min-w-0 flex-1">
              <div className="font-medium">{me?.profile ? `@${me.profile.handle}` : (signer?.label ?? "Wallet")}</div>
              {signer && (
                <a className="block truncate text-xs text-muted underline decoration-line underline-offset-2" href={`https://solscan.io/account/${signer.publicKey.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">
                  {me?.profile ? `${signer.label} · ` : ""}
                  {short} on devnet
                </a>
              )}
            </div>
            {signer?.kind === "wallet" && (
              <button onClick={() => disconnect()} className="h-9 rounded-s px-2 text-xs text-muted ring-1 ring-line hover:text-chalk">
                Disconnect
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-muted">
            {signer?.kind === "wallet" ? "Your wallet, on Solana devnet with test money. The house pays the network fees." : "A guest wallet in this browser, on Solana devnet with test money only. The house pays the network fees."}
          </p>
          {me && !me.profile && (
            <button
              onClick={() => {
                setOpen(false);
                setRegisterOpen(true);
              }}
              className="mt-3 h-11 w-full rounded-m bg-chalk font-semibold text-night"
            >
              Create account
            </button>
          )}
          {me?.profile && (
            <button
              onClick={() => {
                setOpen(false);
                setRegisterOpen(true);
              }}
              className="mt-2 text-xs text-muted underline decoration-line underline-offset-2 hover:text-chalk"
            >
              Change handle
            </button>
          )}
          <button onClick={() => topUp()} disabled={funding} className="mt-3 h-10 w-full rounded-m bg-flare font-semibold text-night disabled:opacity-60">
            {funding ? "Adding test money" : "Add test mUSDC"}
          </button>
          {signer?.kind === "guest" && (
            <>
              <ConnectWallet />
              <button
                onClick={() => {
                  navigator.clipboard.writeText(exportBurner());
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="mt-3 h-10 w-full rounded-m bg-faint text-xs ring-1 ring-line"
              >
                {copied ? "Key copied" : "Copy guest wallet key (to use another device)"}
              </button>
            </>
          )}
          <div className="mt-4 border-t border-line pt-3">
            <p className="text-xs font-medium text-muted">Settings</p>
            <label className="mt-2 flex min-h-11 cursor-pointer items-center justify-between gap-3">
              <span>
                Show chance of winning
                <span className="block text-xs text-muted">e.g. 2.50 is 40%, shown under the odds</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={showPct}
                onClick={() => setShowPct(!showPct)}
                className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${showPct ? "bg-flare" : "bg-faint ring-1 ring-line"}`}
              >
                <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full transition-transform ${showPct ? "translate-x-[18px] bg-night" : "translate-x-0.5 bg-chalk"}`} />
              </button>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

function Header() {
  const { view, setView, stale } = useApp();
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-night/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-6 px-4 lg:px-6">
        <button onClick={() => setView({ tab: "match" })} aria-label="Accana home" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/accana-lockup-dark.svg" alt="Accana" className="h-9 w-auto" />
        </button>
        <nav className="hidden gap-1 lg:flex" aria-label="Main">
          {TABS.map((t) => (
            <button
              key={t.tab}
              onClick={() => setView(t.tab === "match" ? { tab: "match", fixtureId: view.tab === "match" ? view.fixtureId : undefined } : ({ tab: t.tab } as View))}
              aria-current={view.tab === t.tab ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${view.tab === t.tab ? "bg-stand text-chalk" : "text-muted hover:text-chalk"}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto hidden w-full max-w-sm xl:block">
          <Search />
        </div>
        <div className="ml-auto flex items-center gap-3 xl:ml-0">
          {stale && <span className="text-xs text-muted">Reconnecting</span>}
          <button onClick={() => setSearchOpen((o) => !o)} aria-label="Search" aria-expanded={searchOpen} className="grid h-11 w-11 place-items-center rounded-full bg-stand ring-1 ring-line xl:hidden">
            <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4">
              <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
          <Wallet />
        </div>
      </div>
      {searchOpen && (
        <div className="border-t border-line px-4 py-3 xl:hidden">
          <Search onDone={() => setSearchOpen(false)} />
        </div>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line px-4 py-4 text-center text-xs text-muted">
      Unofficial demo. Not affiliated with or endorsed by the Premier League, UEFA or any club. Logos are trademarks of their owners.
    </footer>
  );
}

function Centre() {
  const { view } = useApp();
  if (view.tab === "bets") return <MyBets />;
  if (view.tab === "house") return <House />;
  if (view.tab === "live") return <LiveScores />;
  return <MatchCentre fixtureId={view.fixtureId} />;
}

/** Phone: the latest receipt as a short-lived toast (the slip sheet closes after placing). */
function Toast() {
  const { receipts } = useApp();
  const latest = receipts[0];
  const [visible, setVisible] = useState<string | null>(null);
  useEffect(() => {
    if (!latest || Date.now() - latest.at > 3000) return;
    setVisible(latest.id);
    const t = setTimeout(() => setVisible(null), 4500);
    return () => clearTimeout(t);
  }, [latest]);
  if (!latest || visible !== latest.id) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-[72px] z-30 lg:hidden">
      <div className={`sheet-up rounded-m border-l-4 bg-stand px-4 py-3 shadow-2xl ring-1 ring-line ${latest.ok ? "border-proof" : "border-chalk"}`}>
        <div className="font-medium">{latest.title}</div>
        <div className="text-xs text-muted">{latest.detail}</div>
      </div>
    </div>
  );
}

/** Phone: bottom tabs, a docked slip bar, and the slip as a sheet. */
function PhoneChrome() {
  const { view, setView, selections, slipOpen, setSlipOpen, state } = useApp();
  const legs = selections.filter((s) => !s.inPlay);
  const accaOk = legs.length >= 2 && legs.length <= 5 && new Set(legs.map((l) => l.fixtureId)).size === legs.length;
  const accaOdds = accaOk ? indicativeOdds(state, legs) : null;
  useEffect(() => {
    if (selections.length === 0) setSlipOpen(false);
  }, [selections.length, setSlipOpen]);
  return (
    <div className="lg:hidden">
      {selections.length > 0 && !slipOpen && (
        <button onClick={() => setSlipOpen(true)} className="fixed inset-x-3 bottom-[76px] z-40 flex h-12 items-center justify-between rounded-m bg-flare px-4 font-semibold text-night shadow-xl">
          <span className="flex items-center gap-2">
            Bet slip
            <span className="grid h-7 min-w-7 place-items-center rounded-full bg-night px-2 text-sm text-chalk num">{selections.length}</span>
          </span>
          {accaOdds && <span className="num text-sm">{FOLD_NAMES[legs.length].replace(" accumulator", "")} at {accaOdds.toFixed(2)}</span>}
        </button>
      )}
      {slipOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-night/70" onClick={() => setSlipOpen(false)}>
          <div role="dialog" aria-label="Bet slip" className="sheet-up max-h-[88dvh] overflow-y-auto rounded-t-[22px] bg-stand p-4 pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-title">Bet slip</h2>
              <button onClick={() => setSlipOpen(false)} className="h-11 rounded-full px-4 text-sm text-muted ring-1 ring-line">
                Close
              </button>
            </div>
            <BetSlip onDone={() => setSlipOpen(false)} />
          </div>
        </div>
      )}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-4 border-t border-line bg-night/95 backdrop-blur">
        {TABS.map((t) => {
          const activeAny = view.tab === t.tab;
          return (
            <button
              key={t.tab}
              onClick={() => setView(t.tab === "match" ? { tab: "match" } : ({ tab: t.tab } as View))}
              aria-current={activeAny ? "page" : undefined}
              className={`text-sm font-medium ${activeAny ? "text-chalk" : "text-muted"}`}
            >
              <span className={`mx-auto mb-1 block h-0.5 w-6 rounded-full ${activeAny ? "bg-flare" : "bg-transparent"}`} />
              {t.short ?? t.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function Layout() {
  const { view, setView } = useApp();
  const phoneShowsList = view.tab === "match" && !view.fixtureId;
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 pb-36 pt-4 lg:grid lg:grid-cols-[340px_minmax(0,1fr)_380px] lg:gap-6 lg:px-6 lg:pb-8">
        {/* Fixtures rail (desktop) / list screen (phone) */}
        <aside className={`${phoneShowsList ? "block" : "hidden"} lg:block lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto scrollbar-thin`}>
          <h1 className="mb-4 hidden px-3 font-display text-h lg:block">The house is open.</h1>
          <FixtureList />
        </aside>
        {/* Match centre / my bets / house */}
        <section className={`${phoneShowsList ? "hidden lg:block" : "block"} min-w-0`}>
          {view.tab === "match" && view.fixtureId && (
            <button onClick={() => setView({ tab: "match" })} className="mb-3 text-sm text-muted hover:text-chalk lg:hidden">
              ‹ All matches
            </button>
          )}
          <Centre />
        </section>
        {/* Persistent bet slip (desktop) */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-l bg-stand p-4 scrollbar-thin">
            <h2 className="mb-3 font-display text-title">Bet slip</h2>
            <BetSlip />
          </div>
        </aside>
      </main>
      <Footer />
      <PhoneChrome />
      <Toast />
    </div>
  );
}

export function AppShell() {
  return (
    <AppProvider>
      <Layout />
      <Register />
    </AppProvider>
  );
}
