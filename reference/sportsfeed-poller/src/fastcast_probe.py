"""Probe ESPN FastCast websocket (push feed behind espn.com live pages). Unofficial.
Node's built-in WebSocket can't set Origin, which FastCast requires -> python `websockets`.
  python3 src/fastcast_probe.py <topics,comma,sep> <seconds> [out.jsonl]
"""
import asyncio, json, sys, time, urllib.parse, urllib.request, zlib, base64
from datetime import datetime, timezone

import websockets

topics = sys.argv[1].split(",")
secs = int(sys.argv[2]) if len(sys.argv) > 2 else 60
out = sys.argv[3] if len(sys.argv) > 3 else None


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def decode(pl):
    # envelope: pl = '{"ts":..., "~c":1, "pl":"<base64(zlib(json-patch))>"}'; checkpoints: pl = URL
    if isinstance(pl, str) and pl.startswith("{"):
        try:
            inner = json.loads(pl)
            if isinstance(inner, dict) and "pl" in inner:
                inner["pl"] = decode(inner["pl"])
            return inner
        except Exception:
            return pl
    if isinstance(pl, str) and not pl.startswith("http"):
        try:
            return json.loads(zlib.decompress(base64.b64decode(pl)))
        except Exception:
            return pl
    return pl


async def main():
    host = json.load(urllib.request.urlopen("https://fastcast.semfs.engsvc.go.com/public/websockethost"))
    url = f"wss://{host['ip']}:{host['securePort']}/FastcastService/pubsub/profiles/12000?TrafficManager-Token={urllib.parse.quote(host['token'])}"
    async with websockets.connect(url, origin="https://www.espn.com", max_size=None) as ws:
        await ws.send(json.dumps({"op": "C"}))
        end = time.time() + secs
        while time.time() < end:
            try:
                raw = await asyncio.wait_for(ws.recv(), timeout=max(0.1, end - time.time()))
            except asyncio.TimeoutError:
                break
            d = json.loads(raw)
            if d.get("op") == "C":
                print(now(), "connected sid", d.get("sid"), flush=True)
                for tc in topics:
                    await ws.send(json.dumps({"op": "S", "sid": d["sid"], "tc": tc}))
                continue
            pl = decode(d.get("pl"))
            preview = json.dumps(pl)[:220] if not isinstance(pl, str) else pl[:220]
            print(now(), "op", d.get("op"), "tc", d.get("tc"), "len", len(raw), preview, flush=True)
            if out:
                with open(out, "a") as f:
                    f.write(json.dumps({"at": now(), "op": d.get("op"), "tc": d.get("tc"), "len": len(raw), "pl": pl if len(raw) < 20000 else "<large>"}) + "\n")


asyncio.run(main())
