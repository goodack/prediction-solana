import { agentFail, agentJson, baseOf, preflight } from "@/lib/agent/http";
import { findMarkets } from "@/lib/agent/service";

export const dynamic = "force-dynamic";

/** Matches + prices: GET /api/agent/markets?q=arsenal&when=today&league=epl&limit=10 */
export async function GET(req: Request) {
  try {
    const p = new URL(req.url).searchParams;
    return agentJson(
      await findMarkets(
        { q: p.get("q") ?? undefined, when: p.get("when") ?? undefined, league: p.get("league") ?? undefined, limit: Number(p.get("limit") ?? 12), all: p.get("all") === "1" },
        baseOf(req),
      ),
    );
  } catch (e) {
    return agentFail(e);
  }
}

export const OPTIONS = preflight;
