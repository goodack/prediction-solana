import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction } from "@solana/spl-token";
import { MUSDC } from "@/lib/chain/config";
import * as P from "@/lib/chain/pda";
import { send } from "@/lib/chain/tx";
import { server } from "@/lib/server/env";
import { fail, json, pubkey } from "@/lib/server/http";
import { RelayError } from "@/lib/server/relay";

export const dynamic = "force-dynamic";

const DRIP = 100_000_000n; // 100 mUSDC fallback when the public faucet is rate-limited
let recent: number[] = [];

/** Fallback top-up from the house treasury (the pm-AMM faucet is tried first, from the browser). */
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const user = pubkey(b.user);
    const { conn, sponsor } = server();
    const bal = await conn.getTokenAccountBalance(P.ata(MUSDC, user)).catch(() => null);
    if (bal && Number(bal.value.amount) >= 20_000_000) throw new RelayError("You already have mUSDC");
    recent = recent.filter((t) => Date.now() - t < 3600_000);
    if (recent.length >= 40) throw new RelayError("Top-ups are busy: try again later", 429);
    recent.push(Date.now());
    const sig = await send(conn, [
      createAssociatedTokenAccountIdempotentInstruction(sponsor.publicKey, P.ata(MUSDC, user), user, MUSDC),
      createTransferInstruction(P.ata(MUSDC, sponsor.publicKey), P.ata(MUSDC, user), sponsor.publicKey, DRIP),
    ], [sponsor]);
    return json({ sig, amount: 100 });
  } catch (e) {
    return fail(e);
  }
}
