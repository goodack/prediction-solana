/**
 * Solana Action (Blink) for a shared acca: anyone can back the same selections with their own
 * wallet, from any Blink client (Dialect, X). Devnet test money; the house pays the network fee
 * and co-signs the locked-odds quote, the wallet signs and sends.
 */
import { PublicKey, Transaction } from "@solana/web3.js";
import * as A from "@/lib/chain/accana";
import { MUSDC } from "@/lib/chain/config";
import * as P from "@/lib/chain/pda";
import { buildTx } from "@/lib/chain/tx";
import { server } from "@/lib/server/env";
import * as M from "@/lib/chain/pmamm";
import { quoteAcca, quoteSingle, rateLimit, RelayError } from "@/lib/server/relay";
import { shareView } from "@/lib/server/share";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": DEVNET,
  "Content-Type": "application/json",
};
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });

export async function OPTIONS() {
  return new Response(null, { headers: HEADERS });
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const origin = new URL(req.url).origin;
  const v = await shareView(id).catch(() => null);
  if (!v) return out({ message: "Bet not found" }, 404);
  const picks = v.legs.map((l) => `${l.pick} (${l.match})`).join(" · ");
  const base = `/api/actions/acca/${id}`;
  return out({
    type: "action",
    icon: `${origin}/b/${id}/opengraph-image`,
    title: `${v.handle ? `@${v.handle}'s` : "A"} ${v.kind.toLowerCase()} (placed at ${v.odds.toFixed(2)})`,
    description: `${picks}. Back the same picks at today's odds, locked when you sign, on Accana (Solana devnet, test money; the house pays the fee).`,
    label: "Back it",
    disabled: !v.backable,
    ...(v.backable ? {} : { error: { message: v.status !== "open" ? "This bet has settled" : "One of these matches has started" } }),
    links: {
      actions: [
        { type: "transaction", label: "Back it: 5", href: `${base}?amount=5` },
        { type: "transaction", label: "Back it: 10", href: `${base}?amount=10` },
        { type: "transaction", label: "Back it", href: `${base}?amount={amount}`, parameters: [{ name: "amount", label: "Stake in test mUSDC (1–25)", type: "number", min: 1, max: 25, required: true }] },
      ],
    },
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const amount = Number(new URL(req.url).searchParams.get("amount") ?? 5);
    const body = await req.json().catch(() => ({}));
    let user: PublicKey;
    try {
      user = new PublicKey(String(body.account));
    } catch {
      return out({ message: "Missing wallet" }, 400);
    }
    rateLimit(user.toBase58(), 6);
    const v = await shareView(id);
    if (!v || !v.backable) return out({ message: "This bet can't be backed any more" }, 409);
    const { conn, sponsor, quoter } = server();
    const bal = await conn.getTokenAccountBalance(P.ata(MUSDC, user)).catch(() => null);
    if (!bal || Number(bal.value.amount) / 1e6 < amount) return out({ message: "You need test mUSDC: open accana.vercel.app once to get 1,000 free, then try again" }, 400);
    // a shared single goes through the router: Polymarket-priced locked ticket, or our AMM
    if (v.legs.length === 1) {
      const l = v.legs[0];
      const r = await quoteSingle(user, l.market, l.side === 1 ? "yes" : "no", amount);
      if (!r.quote) {
        const market = new PublicKey(l.market);
        const swap = await M.ixSwap(conn, { signer: user, market, direction: l.side === 1 ? "usdcToYes" : "usdcToNo", amountIn: BigInt(Math.round(amount * 1e6)), creator: P.authorityPda() });
        const tx1: Transaction = await buildTx(conn, sponsor.publicKey, [...M.ixOutcomeAtas(sponsor.publicKey, user, market), swap], 1_000_000);
        tx1.partialSign(sponsor);
        return out({ type: "transaction", transaction: tx1.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), message: `${l.pick} at about ${r.route?.odds.toFixed(2) ?? "market"} (Accana market)` });
      }
      const ix1 = await A.ixPlaceAcca(conn, { user, payer: sponsor.publicKey, quoter: quoter.publicKey, nonce: BigInt(r.quote.nonce), stake: BigInt(r.quote.stake), legs: r.quote.legs.map((q) => ({ market: new PublicKey(q.market), side: q.side })), multiplierBps: BigInt(r.quote.multiplierBps), quoteExpiry: r.quote.expiry });
      const tx2: Transaction = await buildTx(conn, sponsor.publicKey, [ix1], 1_000_000);
      tx2.partialSign(sponsor, quoter);
      return out({ type: "transaction", transaction: tx2.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), message: `${l.pick} at ${r.quote.offeredDecimal.toFixed(2)} locked (Polymarket depth): ${amount} returns ${(r.quote.payout / 1e6).toFixed(2)}` });
    }
    const { quote } = await quoteAcca(user, v.legs.map((l) => ({ market: l.market, side: l.side })), amount);
    const ix = await A.ixPlaceAcca(conn, {
      user,
      payer: sponsor.publicKey,
      quoter: quoter.publicKey,
      nonce: BigInt(quote.nonce),
      stake: BigInt(quote.stake),
      legs: quote.legs.map((l) => ({ market: new PublicKey(l.market), side: l.side })),
      multiplierBps: BigInt(quote.multiplierBps),
      quoteExpiry: quote.expiry,
    });
    const tx: Transaction = await buildTx(conn, sponsor.publicKey, [ix], 1_000_000);
    tx.partialSign(sponsor, quoter);
    return out({
      type: "transaction",
      transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
      message: `${v.kind} at ${quote.offeredDecimal.toFixed(2)} locked: ${amount} returns ${(quote.payout / 1e6).toFixed(2)} test mUSDC`,
    });
  } catch (e) {
    const msg = e instanceof RelayError ? e.message : "Couldn't build the bet: try again";
    return out({ message: msg }, 400);
  }
}
