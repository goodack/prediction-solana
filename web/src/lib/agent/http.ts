import "server-only";
import { fail } from "../server/http";

/** Assistants call these from anywhere (browsers, sandboxes, servers): open CORS, never cached. */
export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-session-id, authorization",
  "access-control-expose-headers": "mcp-session-id",
};

export function agentJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store", ...CORS } });
}

export function agentFail(e: unknown) {
  const r = fail(e);
  for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v);
  return r;
}

export const preflight = () => new Response(null, { status: 204, headers: CORS });

/** Public origin for links back into the app. */
export function baseOf(req: Request): string {
  const env = process.env.PUBLIC_APP_URL;
  if (env) return env.replace(/\/$/, "");
  return new URL(req.url).origin;
}
