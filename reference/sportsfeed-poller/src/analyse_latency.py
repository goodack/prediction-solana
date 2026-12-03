"""Join live-capture logs into a per-goal latency table.
  python3 -I src/analyse_latency.py evidence/live
For each goal keyEvent seen live by the ESPN poller: provider wallclock (~real event time),
first scoreboard score change, first summary score change, keyEvent arrival, FastCast push of
the score, TheSportsDB first-seen.
"""
import json, os, sys
from datetime import datetime

d = sys.argv[1]


def ts(s):
    if s is None:
        return None
    s = s.replace("Z", "+00:00")
    if " " in s and "T" not in s:  # TSDB "2026-12-02 11:09:01" (UTC)
        s = s.replace(" ", "T") + "+00:00"
    return datetime.fromisoformat(s).timestamp()


def load(p):
    if not os.path.exists(p):
        return []
    return [json.loads(l) for l in open(p) if l.strip()]


fc = load(os.path.join(d, "fastcast.jsonl"))
tsdb = load(os.path.join(d, "run1-tsdb.jsonl")) + load(os.path.join(d, "tsdb.jsonl"))
TSDB_MAP = {"401912592": "2579989", "401912738": "2580323", "401912739": "2598422"}

rows = []
for f in sorted(os.listdir(d)):
    import re
    if not re.match(r"^(run1-)?\d+\.jsonl$", f):
        continue
    eid = f.replace("run1-", "")[:-6]
    recs = load(os.path.join(d, f))
    obs = [r["observe"] for r in recs if "observe" in r]
    evs = [r for r in recs if "observe" not in r]
    start = min((ts(r["seenAt"]) for r in evs), default=None)
    for g in evs:
        if g["type"] != "goal" or not g.get("sourceTs"):
            continue
        wall = ts(g["sourceTs"])
        if start and wall < start - 5:  # backlog from before we started polling
            continue
        sc = f'{g["score"]["home"]}-{g["score"]["away"]}'
        first = lambda via: next((ts(o["at"]) for o in obs if o["via"] == via and o["kind"] == "score" and o["value"] == sc), None)
        fcs = None
        for m in fc:
            if m.get("tc", "").endswith(eid) and isinstance(m.get("pl"), dict):
                body = json.dumps(m["pl"])
                if "/score" in body and ts(m["at"]) >= wall - 5:
                    fcs = ts(m["at"]); break
        tsdb_t = None
        tid = TSDB_MAP.get(eid)
        if tid:
            for t in tsdb:
                if t["id"] == tid and t["score"].startswith(sc) and t.get("prev"):
                    tsdb_t = ts(t["at"]); break
        lag = lambda t: None if t is None else round(t - wall, 1)
        rows.append({"file": f, "event": eid, "minute": g.get("minute"), "team": g.get("team"), "score": sc,
                     "wallclock": g["sourceTs"], "scoreboard_s": lag(first("scoreboard")), "summary_score_s": lag(first("summary")),
                     "keyEvent_s": lag(ts(g["seenAt"])), "fastcast_s": lag(fcs), "thesportsdb_s": lag(tsdb_t)})

for r in rows:
    print(json.dumps(r))
