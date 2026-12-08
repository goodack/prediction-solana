import { agentFail, agentJson, baseOf, preflight } from "@/lib/agent/http";
import { myPicks } from "@/lib/agent/service";

export const dynamic = "force-dynamic";

/** A wallet's picks, read-only: GET /api/agent/picks?w=<wallet> */
export async function GET(req: Request) {
  try {
    const w = new URL(req.url).searchParams.get("w") ?? new URL(req.url).searchParams.get("wallet");
    return agentJson(await myPicks(w ?? "", baseOf(req)));
  } catch (e) {
    return agentFail(e);
  }
}

export const OPTIONS = preflight;
