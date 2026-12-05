import { quoteSingle } from "@/lib/server/relay";
import { fail, json, pubkey } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Route a single: { route: { tag, best, odds, accanaOdds, polyOdds }, depth, quote?, sig? } */
export async function POST(req: Request) {
  try {
    const b = await req.json();
    return json(await quoteSingle(pubkey(b.user), String(b.market), b.side === "no" ? "no" : "yes", Number(b.amount)));
  } catch (e) {
    return fail(e);
  }
}
