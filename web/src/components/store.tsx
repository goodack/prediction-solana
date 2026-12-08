"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Wallet } from "@wallet-standard/base";
import type { FixtureView, MarketView, MeView, StateView } from "@/lib/state-types";
import { fundBurner, loadBurner } from "@/lib/client/wallet";
import { identifyGuest, noteConnectedWallet, noteDisconnected, track } from "@/lib/client/analytics";
import { carryReplays } from "@/lib/client/state-merge";
import { poll, somethingLive } from "@/lib/client/poll";
import { connectWallet, disconnectWallet, guestSigner, installedWallets, WALLET_KEY, type AppSigner } from "@/lib/client/signer";

export interface Selection {
  id: string;
  market: string;
  side: "yes" | "no";
  fixtureId: string;
  fixtureName: string;
  label: string;
  kind: string;
  inPlay: boolean;
}

export interface Receipt {
  id: string;
  title: string;
  detail: string;
  sig?: string;
  ok: boolean;
  at: number;
}

export type View = { tab: "match"; fixtureId?: string } | { tab: "live" } | { tab: "bets" } | { tab: "house" };

interface Ctx {
  state: StateView | null;
  me: MeView | null;
  /** The active signer: a connected wallet if there is one, else the guest wallet. */
  signer: AppSigner | null;
  guest: AppSigner | null;
  connect: (w: Wallet) => Promise<void>;
  disconnect: () => Promise<void>;
  selections: Selection[];
  toggleSelection: (a: { fixture: FixtureView; market: MarketView; side: "yes" | "no"; label: string }) => void;
  removeSelection: (id: string) => void;
  clearSelections: () => void;
  receipts: Receipt[];
  pushReceipt: (r: Omit<Receipt, "id" | "at">) => void;
  refreshMe: () => void;
  view: View;
  setView: (v: View) => void;
  slipOpen: boolean;
  setSlipOpen: (b: boolean) => void;
  funding: boolean;
  topUp: () => Promise<void>;
  stale: boolean;
  /** "top" (flagship + anything with markets), "all", or a league code ("nba"). */
  filter: string;
  setFilter: (f: string) => void;
  openBetting: (fixtureId: string) => Promise<void>;
  opening: string | null;
}

const AppCtx = createContext<Ctx | null>(null);
export const selectionId = (market: string, side: string) => `${market}:${side}`;

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("no AppProvider");
  return c;
}

function parseHash(): View {
  if (typeof window === "undefined") return { tab: "match" };
  const h = window.location.hash.slice(1);
  if (h === "bets") return { tab: "bets" };
  if (h === "house") return { tab: "house" };
  if (h === "live") return { tab: "live" };
  const m = h.match(/^m=(.+)$/);
  return { tab: "match", fixtureId: m ? decodeURIComponent(m[1]) : undefined };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<StateView | null>(null);
  const [me, setMe] = useState<MeView | null>(null);
  const [guest, setGuest] = useState<AppSigner | null>(null);
  const [wallet, setWallet] = useState<{ signer: AppSigner; w: Wallet } | null>(null);
  const signer = wallet?.signer ?? guest;
  const [selections, setSelections] = useState<Selection[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [view, setViewState] = useState<View>({ tab: "match" });
  const [slipOpen, setSlipOpen] = useState(false);
  const [funding, setFunding] = useState(false);
  const [stale, setStale] = useState(false);
  const [filter, setFilter] = useState("top");
  const [opening, setOpening] = useState<string | null>(null);
  const fundedOnce = useRef<string | null>(null);

  useEffect(() => {
    const g = guestSigner(loadBurner());
    setGuest(g);
    identifyGuest(g);
    setViewState(parseHash());
    const onHash = () => setViewState(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const setView = useCallback((v: View) => {
    const hash = v.tab === "bets" ? "#bets" : v.tab === "house" ? "#house" : v.tab === "live" ? "#live" : v.fixtureId ? `#m=${encodeURIComponent(v.fixtureId)}` : "#";
    window.history.replaceState(null, "", hash === "#" ? window.location.pathname : hash);
    setViewState(v);
  }, []);

  // Is anything live? Fast polling only then (every /api/state miss costs RPC quota).
  const liveRef = useRef(true);

  // live state: every 2.5 s while something is live, else every 10 s; paused in a hidden tab
  useEffect(() => {
    let alive = true;
    let last: StateView | null = null;
    const seen = new Map<string, number>();
    const load = async () => {
      try {
        const r = await fetch("/api/state", { cache: "no-store" });
        if (!r.ok) throw new Error();
        const j = (await r.json()) as StateView;
        // polls overlap on a slow network: never let an older answer replace a newer one
        if (!alive || (last && j.serverTime < last.serverTime)) return;
        const next: StateView = { ...j, fixtures: carryReplays(last?.fixtures, j.fixtures, seen, Date.now()) };
        last = next;
        liveRef.current = somethingLive(next);
        setState(next);
        setStale(false);
      } catch {
        if (alive) setStale(true);
      }
    };
    const stop = poll(load, () => (liveRef.current ? 2_500 : 10_000));
    return () => {
      alive = false;
      stop();
    };
  }, []);

  // reconnect the wallet used last time (silently: only if the user already approved this site)
  useEffect(() => {
    const name = localStorage.getItem(WALLET_KEY);
    if (!name) return;
    let tries = 0;
    const t = setInterval(async () => {
      const w = installedWallets().find((x) => x.name === name);
      if (w || ++tries > 10) clearInterval(t);
      if (!w) return;
      const s = await connectWallet(w, true).catch(() => null);
      if (s) {
        setWallet({ signer: s, w });
        noteConnectedWallet(s, true);
      }
    }, 300);
    return () => clearInterval(t);
  }, []);

  const refreshMe = useCallback(async () => {
    if (!signer) return;
    try {
      const r = await fetch(`/api/me?w=${signer.publicKey.toBase58()}`, { cache: "no-store" });
      if (r.ok) setMe(await r.json());
    } catch {
      /* keep last */
    }
  }, [signer]);

  useEffect(() => {
    setMe(null);
    if (!signer) return;
    return poll(refreshMe, () => (liveRef.current ? 5_000 : 15_000));
  }, [signer, refreshMe]);

  const pushReceipt = useCallback((r: Omit<Receipt, "id" | "at">) => {
    setReceipts((xs) => [{ ...r, id: Math.random().toString(36).slice(2), at: Date.now() }, ...xs].slice(0, 6));
  }, []);

  // Nothing live to bet on when a visitor arrives? Start (or join) a football replay and land them
  // on it, so there's always an in-play market to try. Once per browser session, only from the
  // default landing (deep links and other tabs are left alone).
  const autoReplayed = useRef(false);
  useEffect(() => {
    if (!state || autoReplayed.current) return;
    autoReplayed.current = true;
    if (window.location.hash || sessionStorage.getItem("accana-auto-replay")) return;
    const liveToBet = state.fixtures.some(
      (f) => (f.phase === "1H" || f.phase === "2H" || f.phase === "HT" || f.phase === "live") && f.markets.some((m) => m.status === "open" || m.status === "suspended"),
    );
    if (liveToBet) return;
    sessionStorage.setItem("accana-auto-replay", "1");
    (async () => {
      try {
        const r = await fetch("/api/replay/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ league: "football" }) });
        const j = await r.json();
        if (!r.ok) return;
        track("replay_started", { league: "football", game: j.game, source: "auto", joined: !!j.already });
        if (window.location.hash) return; // the visitor already went somewhere
        setView({ tab: "match", fixtureId: j.id });
        pushReceipt({
          title: "Nothing's live right now",
          detail: `So here's a replay${j.game ? ` of ${j.game}` : ""} at 3× speed. Back it in play: goal windows suspend on every goal.`,
          ok: true,
        });
      } catch {
        /* the launcher is still there */
      }
    })();
  }, [state, setView, pushReceipt]);

  const topUp = useCallback(async (auto = false) => {
    if (!signer) return;
    setFunding(true);
    try {
      const r = await fundBurner(signer.publicKey.toBase58());
      track("funds_added", { amount: r.amount, via: r.via, auto });
      pushReceipt({ title: `Added ${r.amount} test mUSDC`, detail: r.via === "faucet" ? "From the devnet faucet" : "From the house", ok: true });
      setTimeout(refreshMe, 2_000);
    } catch (e) {
      track("funds_failed", { error: (e as Error).message, auto });
      pushReceipt({ title: "Couldn't add test money", detail: (e as Error).message, ok: false });
    } finally {
      setFunding(false);
    }
  }, [signer, pushReceipt, refreshMe]);

  // first visit with a wallet (guest or connected): fund it automatically, once per wallet
  useEffect(() => {
    if (!me || !signer || me.wallet !== signer.publicKey.toBase58() || fundedOnce.current === me.wallet) return;
    fundedOnce.current = me.wallet;
    const key = `accana-funded:${me.wallet}`;
    const legacy = signer.kind === "guest" && localStorage.getItem("accana-funded");
    if (me.usdc < 1 && !localStorage.getItem(key) && !legacy) {
      localStorage.setItem(key, "1");
      topUp(true);
    }
  }, [me, signer, topUp]);

  const connect = useCallback(
    async (w: Wallet) => {
      try {
        const s = await connectWallet(w);
        if (!s) throw new Error("No Solana account in this wallet");
        localStorage.setItem(WALLET_KEY, w.name);
        setWallet({ signer: s, w });
        noteConnectedWallet(s, false);
        pushReceipt({ title: `Connected ${w.name}`, detail: `${s.publicKey.toBase58().slice(0, 4)}…${s.publicKey.toBase58().slice(-4)} on devnet. The house pays the network fees.`, ok: true });
      } catch (e) {
        track("wallet_connect_failed", { wallet_app: w.name, error: (e as Error).message });
        pushReceipt({ title: `Couldn't connect ${w.name}`, detail: (e as Error).message, ok: false });
      }
    },
    [pushReceipt],
  );
  const disconnect = useCallback(async () => {
    await disconnectWallet(wallet?.w);
    localStorage.removeItem(WALLET_KEY);
    setWallet(null);
    noteDisconnected();
  }, [wallet]);

  // In-play "To win": when a segment suspends and the next opens, the pick follows to the new market
  useEffect(() => {
    if (!state) return;
    setSelections((xs) => {
      let changed = false;
      const next = xs.map((s) => {
        if (!s.kind.startsWith("LW:")) return s;
        const f = state.fixtures.find((x) => x.id === s.fixtureId);
        const cur = f?.markets.find((m) => m.address === s.market);
        if (cur?.status === "open") return s;
        const seg = f?.markets.filter((m) => m.kind.startsWith("LW:") && m.status === "open").sort((a, b) => Number(b.kind.slice(3)) - Number(a.kind.slice(3)))[0];
        if (!seg || seg.address === s.market) return s;
        changed = true;
        return { ...s, id: selectionId(seg.address, s.side), market: seg.address, kind: seg.kind };
      });
      return changed ? next : xs;
    });
  }, [state]);

  const toggleSelection = useCallback((a: { fixture: FixtureView; market: MarketView; side: "yes" | "no"; label: string }) => {
    const id = selectionId(a.market.address, a.side);
    setSelections((xs) => {
      if (xs.some((x) => x.id === id)) return xs.filter((x) => x.id !== id);
      track("selection_added", { market_kind: a.market.kind, side: a.side, fixture: `${a.fixture.home.short} v ${a.fixture.away.short}`, sport: a.fixture.sport, replay: !!a.fixture.replay });
      // one selection per market
      const rest = xs.filter((x) => x.market !== a.market.address);
      return [
        ...rest,
        {
          id,
          market: a.market.address,
          side: a.side,
          fixtureId: a.fixture.id,
          fixtureName: `${a.fixture.home.short} v ${a.fixture.away.short}`,
          label: a.label,
          kind: a.market.kind,
          inPlay: a.market.kind.startsWith("GW:") || a.market.kind.startsWith("LW:"),
        },
      ].slice(-8);
    });
  }, []);

  const openBetting = useCallback(
    async (fixtureId: string) => {
      setOpening(fixtureId);
      try {
        const r = await fetch("/api/markets/open", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fixtureId }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Couldn't open markets");
        track("markets_opened", { fixture_id: fixtureId, source: j.source });
        pushReceipt({ title: "Markets are open", detail: j.source === "polymarket" ? "Priced from Polymarket" : "Priced from our model", ok: true });
      } catch (e) {
        pushReceipt({ title: "Couldn't open markets", detail: (e as Error).message, ok: false });
      } finally {
        setOpening(null);
      }
    },
    [pushReceipt],
  );

  const removeSelection = useCallback((id: string) => setSelections((xs) => xs.filter((x) => x.id !== id)), []);
  const clearSelections = useCallback(() => setSelections([]), []);

  const value = useMemo(
    () => ({ state, me, signer, guest, connect, disconnect, selections, toggleSelection, removeSelection, clearSelections, receipts, pushReceipt, refreshMe, view, setView, slipOpen, setSlipOpen, funding, topUp, stale, filter, setFilter, openBetting, opening }),
    [state, me, signer, guest, connect, disconnect, selections, toggleSelection, removeSelection, clearSelections, receipts, pushReceipt, refreshMe, view, setView, slipOpen, funding, topUp, stale, filter, openBetting, opening],
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

/** Find a market by address across fixtures. */
export function findMarket(state: StateView | null, address: string): { fixture: FixtureView; market: MarketView } | null {
  if (!state) return null;
  for (const f of state.fixtures) {
    const m = f.markets.find((x) => x.address === address);
    if (m) return { fixture: f, market: m };
  }
  return null;
}
