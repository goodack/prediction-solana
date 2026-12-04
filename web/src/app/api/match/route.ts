import { parseMatchData, type MatchData } from "@/lib/feeds/matchdata";
import { parseReplayId } from "@/lib/feeds/replay";
import { leagueByCode } from "@/lib/leagues";
import { fail, json } from "@/lib/server/http";
import { RelayError } from "@/lib/server/relay";
import { getState } from "@/lib/server/state";

export const dynamic = "force-dynamic";

const cache = new Map<string, { at: number; data: MatchData }>();

/** Line-ups (in formation), shot map and team stats for one fixture. */
export async function GET(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    const state = await getState();
    const f = state.fixtures.find((x) => x.id === id);
    if (!f) throw new RelayError("Match not found", 404);
    const live = f.phase === "1H" || f.phase === "2H" || f.phase === "HT" || f.phase === "live";
    const ttl = live ? 15_000 : f.phase === "pre" ? 300_000 : 3_600_000;
    const hit = cache.get(id);
    let data = hit && Date.now() - hit.at < ttl ? hit.data : null;
    if (!data) {
      const lg = leagueByCode(f.league);
      if (!lg) throw new RelayError("League not covered", 404);
      const espnId = f.replay ? parseReplayId(f.id)!.espnId : f.espnId;
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${lg.espn}/summary?event=${espnId}`, {
        headers: { "user-agent": "Mozilla/5.0 (accana demo)", accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new RelayError("Match data unavailable", 502);
      data = parseMatchData(await res.json(), f.sport, f.home.name, f.home.id);
      cache.set(id, { at: Date.now(), data });
    }
    // a replay must not give its ending away: shots up to the replayed minute, stats at full time
    if (f.replay && f.phase !== "FT") {
      const inFirst = f.phase === "1H" || f.phase === "pre";
      const shots = data.shots.filter((s) =>
        f.phase === "pre" ? false : s.period === 1 ? (inFirst ? s.minuteValue / 60 <= f.minute : true) : f.phase === "2H" && s.minuteValue / 60 <= f.minute,
      );
      return json({ ...data, shots, stats: [], replayHidden: true });
    }
    return json(data);
  } catch (e) {
    return fail(e);
  }
}
