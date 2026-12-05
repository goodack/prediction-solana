import { buildAcca, buildCashOutAcca, buildCashOutSingle, buildClaim, buildLp, buildProfile, buildSingle, buildSweep, rateLimit, RelayError } from "@/lib/server/relay";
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
      case "cashout_single":
        return json(await buildCashOutSingle(user, String(b.market), b.side === "no" ? "no" : "yes", b.expect == null ? undefined : Number(b.expect)));
      case "cashout_acca":
        return json(await buildCashOutAcca(user, String(b.acca), b.expect == null ? undefined : Number(b.expect)));
      case "register":
      case "rename":
        return json(await buildProfile(user, b.kind, String(b.handle ?? ""), b.adult === true));
      case "sweep":
        return json(await buildSweep(user, pubkey(b.to)));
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
