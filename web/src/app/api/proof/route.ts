import { fail, json } from "@/lib/server/http";
import { proofView } from "@/lib/server/proof";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Machine-readable suspension log (see /proof). */
export async function GET() {
  try {
    return json(await proofView());
  } catch (e) {
    return fail(e);
  }
}
