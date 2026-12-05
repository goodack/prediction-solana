import "server-only";
/** A placed ticket as a shareable card (share page, OG image, Blink). */
import { PublicKey } from "@solana/web3.js";
import * as A from "../chain/accana";
import { programs } from "../chain/programs";
import { server } from "./env";
import { outcomeLabel } from "./hedge";
import { getState, marketStatus, ourMarkets } from "./state";

const U = 1e6;
export interface ShareLeg {
  market: string;
  side: 1 | 2;
  pick: string;
  match: string;
  crest?: string;
  kickoff?: string;
  open: boolean; // still bettable (pre-match, market open)
  result: "won" | "lost" | "pending" | "void";
}
export interface ShareView {
  address: string;
  handle: string | null;
  kind: "Single" | "Double" | "Treble" | string;
  stake: number;
  odds: number;
  returns: number;
  status: "open" | "won" | "lost" | "cashed_out";
  legs: ShareLeg[];
  backable: boolean; // every leg still open → anyone can back the same selections
}

const FOLDS = ["", "Single", "Double", "Treble", "4-fold acca", "5-fold acca"];

export async function shareView(address: string): Promise<ShareView | null> {
  let pk: PublicKey;
  try {
    pk = new PublicKey(address);
  } catch {
    return null;
  }
  const { conn } = server();
  const { accana } = programs(conn);
  const a = await accana.account.acca.fetchNullable(pk);
  if (!a) return null;
  const [markets, state, profile] = await Promise.all([ourMarkets(), getState(), A.fetchProfile(conn, a.owner).catch(() => null)]);
  const now = Math.floor(Date.now() / 1000);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const legs: ShareLeg[] = (a.legs as any[]).slice(0, a.legCount).map((l) => {
    const m = markets.find((x) => x.address === l.market.toBase58());
    const f = state.fixtures.find((x) => x.id === m?.parsed?.eventId);
    const result: ShareLeg["result"] = l.side === 0 ? "void" : m?.resolved ? (m.winningSide === l.side ? "won" : "lost") : "pending";
    return {
      market: l.market.toBase58(),
      side: (l.side || 1) as 1 | 2,
      pick: outcomeLabel(f, m?.parsed?.kind ?? "", m?.parsed?.label ?? "", (l.side || 1) as 1 | 2),
      match: f ? `${f.home.short} v ${f.away.short}` : "Match",
      // the picked team's crest (away win → away crest)
      crest: (m?.parsed?.kind === "1X2:A" || m?.parsed?.kind === "ML:A") && l.side !== 2 ? f?.away.logo : f?.home.logo,
      kickoff: f?.kickoff,
      open: !!m && !m.resolved && marketStatus(m, now) === "open" && !(m.parsed?.kind ?? "").startsWith("GW:"),
      result,
    };
  });
  const status = (["open", "won", "lost", "cashed_out"][a.status] ?? "open") as ShareView["status"];
  const stake = a.stake.toNumber() / U;
  const odds = a.multiplierBps.toNumber() / 1e4;
  return {
    address,
    handle: profile ? (profile.handle as string) : null,
    kind: FOLDS[legs.length] ?? `${legs.length}-fold acca`,
    stake,
    odds,
    returns: Math.floor(stake * odds * 100) / 100,
    status,
    legs,
    backable: status === "open" && legs.every((l) => l.open),
  };
}
