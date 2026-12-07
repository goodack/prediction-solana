import { agentFail, agentJson, baseOf, preflight } from "@/lib/agent/http";
import { getMatch } from "@/lib/agent/service";

export const dynamic = "force-dynamic";

/** One match: score, goals and every price. GET /api/agent/match?id=<match id> */
export async function GET(req: Request) {
  try {
    return agentJson(await getMatch(new URL(req.url).searchParams.get("id") ?? "", baseOf(req)));
  } catch (e) {
    return agentFail(e);
  }
}

export const OPTIONS = preflight;
