import "server-only";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import * as A from "../chain/accana";
import { ACCANA_PROGRAM_ID, MUSDC } from "../chain/config";
import * as P from "../chain/pda";
import { fetchMarketsByAuthority, type MarketState } from "../chain/pmamm";
import { allFixtures } from "../live/fixtures";
import { parseWindowLabel } from "../live/plan";
import type { Fixture } from "../feeds/types";
import type { AccaView, FixtureView, MarketStatus, MarketView, MeView, PoolView, PositionView, StateView } from "../state-types";
import { server } from "./env";
import { accaCashOutView, accaLeg, liveFairFor, singleCashOutView } from "./cashout";
import { polyEvent } from "../feeds/fair";
import { txoddsProofs } from "./txodds";

// Which fixtures Polymarket lists (for the source tags): read from a cache, refreshed in the
// background so /api/state never waits on Polymarket.
const polyListed = new Map<string, { at: number; v: boolean }>();
let polyRefreshing = false;
function refreshPolyListed(fixtures: { id: string; home: Fixture["home"]; away: Fixture["away"]; kickoff: string; league: string }[]) {
  if (polyRefreshing) return;
  const stale = fixtures.filter((f) => !polyListed.has(f.id) || Date.now() - polyListed.get(f.id)!.at > 10 * 60_000);
  if (stale.length === 0) return;
  polyRefreshing = true;
  (async () => {
    for (const f of stale.slice(0, 40)) {
      const ev = await polyEvent(f).catch(() => null);
      polyListed.set(f.id, { at: Date.now(), v: !!ev });
    }
  })().finally(() => (polyRefreshing = false));
}

const U = 1e6;
let marketCache: { at: number; markets: MarketState[] } | null = null;
let stateCache: { at: number; state: StateView } | null = null;
const epochCache = new Map<number, { epoch: number; price: number; pnl: number; ts: number }>();

export async function ourMarkets(maxAgeMs = 2_000): Promise<MarketState[]> {
  if (marketCache && Date.now() - marketCache.at < maxAgeMs) return marketCache.markets;
  const { conn } = server();
  const markets = await fetchMarketsByAuthority(conn, P.authorityPda());
  marketCache = { at: Date.now(), markets };
  return markets;
}

export function marketStatus(m: MarketState, now: number, score?: { home: number; away: number }): MarketStatus {
  if (m.resolved) return "settled";
  if (m.suspended) {
    const k = m.parsed?.kind ?? "";
    // pre-match markets withdrawn at kick-off are closed; windows withdrawn on a goal are suspended
    if (k.startsWith("GW:")) {
      const w = parseWindowLabel(m.parsed!.label);
      // Card yellow means a goal suspension only: a window that simply ran out is closed.
      const goal = !!w && !!score && (score.home !== w.home || score.away !== w.away);
      return goal && now - m.lastAccrualTs < 90 ? "suspended" : "closed";
    }
    return "closed";
  }
  if (now >= m.endTs) return "closed";
  return "open";
}

export function marketView(m: MarketState, now: number, score?: { home: number; away: number }): MarketView {
  const kind = m.parsed?.kind ?? "";
  return {
    address: m.address,
    kind,
    label: m.parsed?.label ?? m.name,
    price: m.price,
    seedPrice: m.initialPriceBps / 1e4,
    status: marketStatus(m, now, score),
    winningSide: m.winningSide,
    endTs: m.endTs,
    window: kind.startsWith("GW:") ? parseWindowLabel(m.parsed!.label) ?? undefined : undefined,
    suspendedAt: m.suspended ? m.lastAccrualTs : undefined,
    amm: m.suspended ? undefined : { x: m.reserveYes, y: m.reserveNo, lEff: m.lZero * Math.sqrt(Math.max(m.endTs - m.lastAccrualTs, 1)) },
  };
}

async function poolView(): Promise<PoolView | null> {
  const { conn } = server();
  const p = await A.fetchPool(conn);
  if (!p) return null;
  const vault = Number(await conn.getTokenAccountBalance(P.vaultAta()).then((r) => r.value.amount).catch(() => "0")) / U;
  const totalShares = Number(BigInt(p.totalShares.toString())) / U;
  const equity = p.lastEquity.toNumber() / U;
  const epoch = p.epoch.toNumber();
  for (let e = Math.max(0, epoch - 8); e < epoch; e++) {
    if (epochCache.has(e)) continue;
    const r = await A.fetchEpoch(conn, e).catch(() => null);
    if (r) epochCache.set(e, { epoch: e, price: Number(BigInt(r.price.toString())) / 1e12, pnl: r.pnl.toNumber() / U, ts: r.ts.toNumber() });
  }
  const capital = equity + p.reserve.toNumber() / U;
  return {
    equity,
    reserve: p.reserve.toNumber() / U,
    protocolFees: p.protocolFees.toNumber() / U,
    pendingDeposits: p.pendingDeposits.toNumber() / U,
    claimable: p.claimable.toNumber() / U,
    totalShares,
    sharePrice: totalShares > 0 ? equity / totalShares : 1,
    hwm: Number(BigInt(p.hwmPrice.toString())) / 1e12,
    epoch,
    lastEpochTs: p.lastEpochTs.toNumber(),
    epochIntervalSecs: p.epochIntervalSecs.toNumber(),
    liability: p.liability.toNumber() / U,
    openTickets: p.openTickets.toNumber(),
    openMarkets: p.openMarkets,
    paused: p.paused,
    vault,
    capital,
    ticketCap: (capital * p.ticketCapBps) / 10_000,
    epochs: [...epochCache.values()].filter((e) => e.epoch < epoch).sort((a, b) => a.epoch - b.epoch),
  };
}

export async function getState(): Promise<StateView> {
  if (stateCache && Date.now() - stateCache.at < 1_500) return stateCache.state;
  const now = Math.floor(Date.now() / 1000);
  const markets = await ourMarkets();
  const [fixtures, pool, proofs] = await Promise.all([allFixtures(markets, now), poolView(), txoddsProofs().catch(() => new Map())]);
  const byFixture = new Map<string, MarketView[]>();
  const scoreOf = new Map(fixtures.map((f) => [f.id, f.score]));
  for (const m of markets) {
    const id = m.parsed?.eventId;
    if (!id) continue;
    const arr = byFixture.get(id) ?? [];
    arr.push(marketView(m, now, scoreOf.get(id)));
    byFixture.set(id, arr);
  }
  const views: FixtureView[] = fixtures
    .filter((f) => f.phase !== "postponed")
    .filter((f) => {
      const ko = new Date(f.kickoff).getTime() / 1000;
      // keep live, upcoming (3 days) and anything finished in the last 12 h
      return f.phase !== "FT" || now - ko < 14 * 3600 || byFixture.has(f.id);
    })
    .map((f) => ({ ...f, markets: (byFixture.get(f.id) ?? []).sort((a, b) => a.kind.localeCompare(b.kind)), poly: polyListed.get(f.id)?.v ?? false, txodds: proofs.get(f.id) ? { outcome: proofs.get(f.id)!.outcome, proofTx: proofs.get(f.id)!.proofTx } : undefined }));
  refreshPolyListed(views.filter((f) => f.phase === "pre" && !f.replay && f.markets.some((m) => m.status === "open")));
  const state: StateView = { serverTime: now, fixtures: views, pool, program: ACCANA_PROGRAM_ID.toBase58(), authority: P.authorityPda().toBase58() };
  stateCache = { at: Date.now(), state };
  return state;
}

export async function getMe(wallet: PublicKey): Promise<MeView> {
  const { conn } = server();
  const now = Math.floor(Date.now() / 1000);
  const markets = await ourMarkets();
  const byYes = new Map<string, MarketState>();
  const byNo = new Map<string, MarketState>();
  const byAddr = new Map<string, MarketState>();
  for (const m of markets) {
    const pk = new PublicKey(m.address);
    byYes.set(P.yesMint(pk).toBase58(), m);
    byNo.set(P.noMint(pk).toBase58(), m);
    byAddr.set(m.address, m);
  }
  const [sol, tokens, accas, lp, pool, st, prof] = await Promise.all([
    conn.getBalance(wallet),
    conn.getParsedTokenAccountsByOwner(wallet, { programId: TOKEN_PROGRAM_ID }),
    A.fetchAccasByOwner(conn, wallet),
    A.fetchLpPosition(conn, wallet),
    A.fetchPool(conn),
    getState().catch(() => null),
    A.fetchProfile(conn, wallet).catch(() => null),
  ]);
  const fixtureOf = (id?: string) => (id ? st?.fixtures.find((f) => f.id === id) : undefined);
  // live Polymarket prices for the in-play matches this wallet has bets on
  const betMarkets = new Set<string>();
  for (const t of tokens.value) {
    const mint = t.account.data.parsed.info.mint;
    const m = byYes.get(mint) ?? byNo.get(mint);
    if (m) betMarkets.add(m.address);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const { account: a } of accas as any[]) if (a.status === 0) for (const l of a.legs.slice(0, a.legCount)) betMarkets.add(l.market.toBase58());
  const live = await liveFairFor([...betMarkets].map((x) => fixtureOf(byAddr.get(x)?.parsed?.eventId)));
  let usdc = 0;
  const positions: PositionView[] = [];
  for (const t of tokens.value) {
    const info = t.account.data.parsed.info;
    const amt = Number(info.tokenAmount.amount) / U;
    if (info.mint === MUSDC.toBase58()) {
      usdc = amt;
      continue;
    }
    const yes = byYes.get(info.mint);
    const m = yes ?? byNo.get(info.mint);
    if (!m || amt < 0.000001) continue;
    const side = yes ? "yes" : "no";
    const status = marketStatus(m, now);
    const fx = fixtureOf(m.parsed?.eventId);
    positions.push({
      market: m.address,
      fixtureId: m.parsed?.eventId ?? "",
      kind: m.parsed?.kind ?? "",
      label: m.parsed?.label ?? "",
      side,
      shares: amt,
      price: m.price == null ? null : side === "yes" ? m.price : 1 - m.price,
      status,
      won: m.resolved ? (m.winningSide === 1) === (side === "yes") : null,
      cashOut: m.resolved ? undefined : singleCashOutView(m, side, amt, fx, markets, now, live),
    });
  }
  const accaViews: AccaView[] = accas
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map(({ publicKey, account: a }: any): AccaView => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const legs = a.legs.slice(0, a.legCount) as any[];
      const status = (["open", "won", "lost", "cashed_out"][a.status] ?? "open") as AccaView["status"];
      const locked = Math.floor((a.stake.toNumber() * a.multiplierBps.toNumber()) / 1e4);
      return {
        address: publicKey.toBase58(),
        nonce: a.nonce.toString(),
        stake: a.stake.toNumber() / U,
        odds: a.multiplierBps.toNumber() / 1e4,
        payout: (status === "cashed_out" ? locked : a.payout.toNumber()) / U,
        cashedOut: status === "cashed_out" ? a.payout.toNumber() / U : undefined,
        status,
        placedTs: a.placedTs.toNumber(),
        settledTs: a.settledTs.toNumber(),
        cashOut:
          status === "open"
            ? accaCashOutView(
                a.payout.toNumber(),
                legs.map((l) => {
                  const m = byAddr.get(l.market.toBase58());
                  return accaLeg(m, l.side, fixtureOf(m?.parsed?.eventId), markets, now, live);
                }),
              )
            : undefined,
        legs: legs.map((l) => {
          const m = byAddr.get(l.market.toBase58());
          const result: "won" | "lost" | "pending" | "void" = l.side === 0 ? "void" : m?.resolved ? (m.winningSide === l.side ? "won" : "lost") : "pending";
          return { market: l.market.toBase58(), side: l.side, fixtureId: m?.parsed?.eventId, kind: m?.parsed?.kind, label: m?.parsed?.label, status: m ? marketStatus(m, now) : undefined, result };
        }),
      };
    })
    .sort((x: AccaView, y: AccaView) => y.placedTs - x.placedTs);
  let lpView: MeView["lp"] = null;
  if (lp) {
    const shares = Number(BigInt(lp.shares.toString())) / U;
    const totalShares = pool ? Number(BigInt(pool.totalShares.toString())) / U : 0;
    const price = pool && totalShares > 0 ? pool.lastEquity.toNumber() / U / totalShares : 1;
    lpView = {
      shares,
      pendingDeposit: lp.pendingDeposit.toNumber() / U,
      pendingWithdrawShares: Number(BigInt(lp.pendingWithdrawShares.toString())) / U,
      pendingEpoch: lp.pendingEpoch.toNumber(),
      claimable: lp.claimable.toNumber() / U,
      value: shares * price,
    };
  }
  const profile = prof ? { handle: prof.handle as string, adult: !!prof.adult, createdTs: prof.createdTs.toNumber() } : null;
  return { wallet: wallet.toBase58(), profile, usdc, sol: sol / 1e9, positions, accas: accaViews, lp: lpView };
}
