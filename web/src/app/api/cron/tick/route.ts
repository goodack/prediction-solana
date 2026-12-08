import { runLoop } from "@/lib/live/tick";
import { server } from "@/lib/server/env";
import { json } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Vercel cron (every minute): run the live loop for ~55 s, ticking every 3 s while a game is live, else every 15 s. */
export async function GET(req: Request) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) return json({ error: "unauthorized" }, 401);
  const { conn, operator, sponsor } = server();
  const lines: string[] = [];
  const r = await runLoop({ conn, operator, sponsor, log: (m) => { lines.push(m); console.log(m); } }, Number(process.env.LOOP_BUDGET_MS ?? 55_000));
  return json({ ...r, log: lines.slice(-50) });
}
