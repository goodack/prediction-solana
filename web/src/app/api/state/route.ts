import { getState } from "@/lib/server/state";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json(await getState());
  } catch (e) {
    return fail(e);
  }
}
