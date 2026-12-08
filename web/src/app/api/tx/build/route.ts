import { buildAcca, buildClaim, buildLp, buildSingle, rateLimit, RelayError } from "@/lib/server/relay";
import { fail, json, pubkey } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const b = await req.json();
    const user = pubkey(b.user);
    rateLimit(user.toBase58());
    switch (b.kind) {
      case "single":
        return json(await buildSingle(user, String(b.market), b.side === "no" ? "no" : "yes", Number(b.amount)));
      case "claim":
        return json(await buildClaim(user, String(b.market)));
      case "acca":
        return json(await buildAcca(user, b.quote, String(b.sig)));
      case "lp_deposit":
      case "lp_withdraw":
      case "lp_claim":
        return json(await buildLp(user, b.kind, Number(b.amount)));
      default:
        throw new RelayError("Unknown kind");
    }
  } catch (e) {
    return fail(e);
  }
}
