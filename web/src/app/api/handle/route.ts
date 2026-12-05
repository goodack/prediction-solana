import * as A from "@/lib/chain/accana";
import { server } from "@/lib/server/env";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Is a handle free? GET /api/handle?h=name → { handle, valid, available } */
export async function GET(req: Request) {
  try {
    const h = (new URL(req.url).searchParams.get("h") ?? "").trim().toLowerCase();
    const valid = A.HANDLE_RE.test(h);
    const available = valid ? !(await A.handleTaken(server().conn, h)) : false;
    return json({ handle: h, valid, available });
  } catch (e) {
    return fail(e);
  }
}
