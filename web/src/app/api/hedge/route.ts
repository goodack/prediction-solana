import { hedgeDesk } from "@/lib/server/hedge";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET() {
  try {
    return json(await hedgeDesk());
  } catch (e) {
    return fail(e);
  }
}
