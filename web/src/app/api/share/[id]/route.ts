import { shareView } from "@/lib/server/share";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const v = await shareView(id);
    return v ? json(v) : json({ error: "Bet not found" }, 404);
  } catch (e) {
    return fail(e);
  }
}
