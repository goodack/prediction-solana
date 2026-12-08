import { baseOf, CORS } from "@/lib/agent/http";
import { agentGuide } from "@/lib/agent/guide";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return new Response(agentGuide(baseOf(req)), {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300", ...CORS },
  });
}
