import { quoteAcca } from "@/lib/server/relay";
import { fail, json, pubkey } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const b = await req.json();
    return json(await quoteAcca(pubkey(b.user), b.legs, Number(b.stake)));
  } catch (e) {
    return fail(e);
  }
}
