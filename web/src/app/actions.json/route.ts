/** Solana Actions discovery: share links /b/<acca> unfurl as Blinks. */
const HEADERS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,OPTIONS", "Content-Type": "application/json" };
export const dynamic = "force-static";
export function GET() {
  return new Response(JSON.stringify({ rules: [{ pathPattern: "/b/*", apiPath: "/api/actions/acca/*" }] }), { headers: HEADERS });
}
export function OPTIONS() {
  return new Response(null, { headers: HEADERS });
}
