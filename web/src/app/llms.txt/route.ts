import { baseOf, CORS } from "@/lib/agent/http";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const base = baseOf(req);
  const body = `# Accana

> Sports prediction market on Solana devnet: back picks and accas on football, NFL, NBA and NHL, before kick-off and in play. Test money only.

## For assistants
- [Assistant guide](${base}/agents.md): read-only API and MCP connector for a user's picks, matches and prices
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300", ...CORS } });
}
