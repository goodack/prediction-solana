import { getMe } from "@/lib/server/state";
import { fail, json, pubkey } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const w = new URL(req.url).searchParams.get("w");
    return json(await getMe(pubkey(w)));
  } catch (e) {
    return fail(e);
  }
}
