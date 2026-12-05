import "server-only";
/**
 * Lay-off desk (paper mode): the pool's exposure per outcome from its open tickets, and the
 * Polymarket order that would offset what's above the threshold, priced on the live book.
 * Test money: nothing is traded; a real order would go through Jupiter Predict (founder OK).
 */
import { PublicKey } from "@solana/web3.js";
import * as A from "../chain/accana";
import { costForShares, polyAsks, polyTokens } from "../feeds/polybook";
import type { Fixture } from "../feeds/types";
import { HEDGE_THRESHOLD, layOffShares, legExposures, type HedgeTicket } from "../pricing/hedge";
import type { HedgeDeskView } from "../state-types";
import { accaLeg, liveFairFor } from "./cashout";
import { server } from "./env";
import { getState, ourMarkets } from "./state";

const U = 1e6;
let cache: { at: number; view: HedgeDeskView } | null = null;

export function outcomeLabel(f: Fixture | undefined, kind: string, label: string, side: 1 | 2): string {
  const yes = side === 1;
  if (!f) return `${kind} ${yes ? "yes" : "no"}`;
  if (kind === "1X2:H" || kind === "ML:H") return yes ? `${f.home.short} win` : `${f.home.short} don't win`;
  if (kind === "1X2:A" || kind === "ML:A") return yes ? `${f.away.short} win` : `${f.away.short} don't win`;
  if (kind === "1X2:D") return yes ? "Draw" : "No draw";
  if (kind === "OU25") return yes ? "Over 2.5 goals" : "Under 2.5 goals";
  if (kind === "TOT") return `${yes ? "Over" : "Under"} ${label}`;
  return kind;
}

export async function hedgeDesk(): Promise<HedgeDeskView> {
  if (cache && Date.now() - cache.at < 30_000) return cache.view;
  const { conn } = server();
  const now = Math.floor(Date.now() / 1000);
  const [markets, state, accas] = await Promise.all([ourMarkets(), getState(), A.fetchAllAccas(conn)]);
  const byAddr = new Map(markets.map((m) => [m.address, m]));
  const fixtureOf = (id?: string) => state.fixtures.find((f) => f.id === id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const open = accas.filter((x: any) => x.account.status === 0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const legFixtures = open.flatMap((x: any) => x.account.legs.slice(0, x.account.legCount).map((l: any) => fixtureOf(byAddr.get(l.market.toBase58())?.parsed?.eventId)));
  const live = await liveFairFor(legFixtures);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tickets: HedgeTicket[] = open.map(({ account: a }: any) => ({
    payout: a.payout.toNumber() / U,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    legs: a.legs.slice(0, a.legCount).map((l: any) => {
      const market = (l.market as PublicKey).toBase58();
      if (l.side === 0) return { market, side: 1 as const, prob: 1, decided: "won" as const }; // void leg
      const m = byAddr.get(market);
      const s = accaLeg(m, l.side, fixtureOf(m?.parsed?.eventId), markets, now, live);
      if (s.state === "won" || s.state === "lost") return { market, side: l.side, prob: s.state === "won" ? 1 : 0, decided: s.state };
      const seed = m ? (l.side === 1 ? m.initialPriceBps / 1e4 : 1 - m.initialPriceBps / 1e4) : 0.5;
      return { market, side: l.side, prob: s.state === "open" ? s.prob : seed };
    }),
  }));
  const exposures = legExposures(tickets);
  const rows: HedgeDeskView["rows"] = [];
  for (const e of exposures.slice(0, 12)) {
    const m = byAddr.get(e.market);
    const f = fixtureOf(m?.parsed?.eventId);
    const shares = layOffShares(e.exposure);
    const row: HedgeDeskView["rows"][number] = {
      fixture: f ? `${f.home.short} v ${f.away.short}` : "Match",
      fixtureId: f?.id ?? "",
      outcome: outcomeLabel(f, m?.parsed?.kind ?? "", m?.parsed?.label ?? "", e.side),
      exposure: Math.round(e.exposure * 100) / 100,
      tickets: e.tickets,
      layOff: shares > 0 ? { shares: Math.round(shares * 100) / 100, cost: null, avg: null, venue: null } : null,
    };
    if (shares > 0 && f && m && !f.replay) {
      const t = await polyTokens(f, m.parsed!.kind, m.parsed!.label).catch(() => null);
      if (t) {
        const token = e.side === 1 ? t.yes : t.no;
        const asks = (await polyAsks([token]).catch(() => new Map())).get(token) ?? [];
        const c = costForShares(asks, shares);
        if (c.got > 0) row.layOff = { shares: Math.round(c.got * 100) / 100, cost: Math.round(c.cost * 100) / 100, avg: Math.round(c.avg * 1000) / 1000, venue: "Polymarket" };
      }
    }
    rows.push(row);
  }
  const view: HedgeDeskView = {
    threshold: HEDGE_THRESHOLD,
    openTickets: open.length,
    totalExposure: Math.round(exposures.reduce((s, e) => s + e.exposure, 0) * 100) / 100,
    layOffCost: Math.round(rows.reduce((s, r) => s + (r.layOff?.cost ?? 0), 0) * 100) / 100,
    rows,
    at: now,
  };
  cache = { at: Date.now(), view };
  return view;
}
