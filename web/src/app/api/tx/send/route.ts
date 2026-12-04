import { relaySend } from "@/lib/server/relay";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const b = await req.json();
    return json(await relaySend(String(b.tx), b.meta, String(b.token)));
  } catch (e) {
    return fail(e);
  }
}
