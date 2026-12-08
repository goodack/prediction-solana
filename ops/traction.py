#!/usr/bin/env python3
"""Count real on-chain usage of Accana's pm-AMM markets on devnet -> docs/evidence/traction.md

Every user transaction goes through the relay, and the relay's sponsor pays the fee, so the
sponsor's signature history is the complete list of user activity. Each transaction is
classified by its instructions:
  pick      = PREDICT pm-AMM `swap` signed by a user
  claim     = pm-AMM `claim_winnings`
  acca      = Accana `place_acca`
  lp        = Accana `lp_deposit`
Users are the non-sponsor signers. Wallets whose keys we hold (~/.config/matchday/keys) are
counted as "team"; every other wallet is "other". "Other" still includes burner wallets made by
our own browser smoke tests and demo recordings, which can't be told apart on-chain.

Usage: python3 -I ops/traction.py [RPC_URL]   (needs an RPC with tx history; public devnet works, slowly)
Stdlib only.
"""
import hashlib, json, os, sys, time, urllib.error, urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone

RPC = sys.argv[1] if len(sys.argv) > 1 else "https://api.devnet.solana.com"
SPONSOR = "99k1dMao2Qgrd8wjyfAcScbuRCnqHUfz7TZziJSPvJEC"
PM_AMM = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"
ACCANA = "Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R"
AUTHORITY = "Dj2gnp2NQcGPrKGZeToJFrPwy8fwz7bQag4pn4UvXJyr"
MUSDC = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"
KEYS = os.path.expanduser("~/.config/matchday/keys")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "evidence", "traction.md")
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".context", "traction-cache.json")

B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
def b58enc(b: bytes) -> str:
    n = int.from_bytes(b, "big"); s = ""
    while n: n, r = divmod(n, 58); s = B58[r] + s
    return "1" * (len(b) - len(b.lstrip(b"\0"))) + s
def b58dec(s: str) -> bytes:
    n = 0
    for c in s: n = n * 58 + B58.index(c)
    b = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return b"\0" * (len(s) - len(s.lstrip("1"))) + b

def anchor_disc(name: str) -> bytes: return hashlib.sha256(f"global:{name}".encode()).digest()[:8]
PM_SWAP = bytes([248, 198, 158, 145, 225, 117, 135, 200])
PM_CLAIM = bytes([161, 215, 24, 59, 14, 236, 242, 221])
PLACE_ACCA, LP_DEPOSIT = anchor_disc("place_acca"), anchor_disc("lp_deposit")

def rpc(method, params, tries=12):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    for i in range(tries):
        try:
            req = urllib.request.Request(RPC, body, {"content-type": "application/json"})
            d = json.load(urllib.request.urlopen(req, timeout=60))
            if "error" in d: raise RuntimeError(d["error"])
            return d["result"]
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            time.sleep(min(2 ** i, 30))
    raise RuntimeError(f"{method} failed after {tries} tries")

def team_wallets() -> set:
    out = set()
    for root, _, files in os.walk(KEYS):
        for f in files:
            if not f.endswith(".json"): continue
            try:
                k = json.load(open(os.path.join(root, f)))
                if isinstance(k, list) and len(k) == 64: out.add(b58enc(bytes(k[32:])))
            except Exception: pass
    return out

def main():
    team = team_wallets()
    cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
    markets = rpc("getProgramAccounts", [PM_AMM, {"encoding": "base64", "dataSlice": {"offset": 0, "length": 0},
                  "filters": [{"memcmp": {"offset": 8, "bytes": AUTHORITY}}]}])
    sigs, before = [], None
    while True:
        p = {"limit": 1000, **({"before": before} if before else {})}
        page = rpc("getSignaturesForAddress", [SPONSOR, p])
        sigs += [s for s in page if s.get("err") is None]
        if len(page) < 1000: break
        before = page[-1]["signature"]
    print(f"{len(markets)} markets, {len(sigs)} sponsor txs", file=sys.stderr)

    for i, s in enumerate(sigs):
        sig = s["signature"]
        if sig in cache: continue
        tx = rpc("getTransaction", [sig, {"encoding": "json", "maxSupportedTransactionVersion": 0, "commitment": "confirmed"}])
        if not tx: continue
        msg = tx["transaction"]["message"]
        keys = msg["accountKeys"] + (tx["meta"].get("loadedAddresses", {}).get("writable", []) + tx["meta"].get("loadedAddresses", {}).get("readonly", []))
        signers = keys[: msg["header"]["numRequiredSignatures"]]
        kinds = []
        for ix in msg["instructions"]:
            prog, data = keys[ix["programIdIndex"]], b58dec(ix["data"])[:8] if ix["data"] else b""
            if prog == PM_AMM and data == PM_SWAP: kinds.append("pick")
            elif prog == PM_AMM and data == PM_CLAIM: kinds.append("claim")
            elif prog == ACCANA and data == PLACE_ACCA: kinds.append("acca")
            elif prog == ACCANA and data == LP_DEPOSIT: kinds.append("lp")
        users = [k for k in signers if k != SPONSOR]
        spent = 0.0
        for pre in tx["meta"].get("preTokenBalances") or []:
            if pre.get("mint") != MUSDC or pre.get("owner") not in users: continue
            post = next((q for q in tx["meta"].get("postTokenBalances") or [] if q["accountIndex"] == pre["accountIndex"]), None)
            if post: spent += max(0.0, float(pre["uiTokenAmount"]["uiAmountString"]) - float(post["uiTokenAmount"]["uiAmountString"]))
        cache[sig] = {"t": tx.get("blockTime"), "kinds": kinds, "users": users, "spent": spent}
        if i % 50 == 0:
            os.makedirs(os.path.dirname(CACHE), exist_ok=True); json.dump(cache, open(CACHE, "w"))
            print(f"  {i}/{len(sigs)}", file=sys.stderr)
        time.sleep(0.25)
    os.makedirs(os.path.dirname(CACHE), exist_ok=True); json.dump(cache, open(CACHE, "w"))

    rows = [cache[s["signature"]] for s in sigs if s["signature"] in cache]
    agg = {g: Counter() for g in ("team", "other")}
    vol = defaultdict(float); wallets = {g: set() for g in agg}; days = Counter(); first = last = None
    for r in rows:
        if not r["kinds"] or not r["users"]: continue
        g = "team" if all(u in team for u in r["users"]) else "other"
        for k in r["kinds"]: agg[g][k] += 1
        if any(k in ("pick", "acca", "lp") for k in r["kinds"]):
            wallets[g].update(r["users"]); vol[g] += r["spent"]
            if r["t"]:
                d = datetime.fromtimestamp(r["t"], timezone.utc); days[d.strftime("%a %d %b")] += 1
                first = min(first or d, d); last = max(last or d, d)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    tot = lambda k: agg["team"][k] + agg["other"][k]
    md = [f"# Usage on devnet (snapshot {now})", "",
          f"Counted from the chain by [`ops/traction.py`](../../ops/traction.py): every transaction paid by the relay's sponsor (`{SPONSOR}`), classified by instruction. Test money (devnet mUSDC).", "",
          f"- **{len(markets)} PREDICT pm-AMM markets** created and seeded by the Accana house (authority PDA `{AUTHORITY}`).",
          f"- **{tot('pick')} picks** (pm-AMM swaps), **{tot('acca')} accas**, **{tot('claim')} winnings claimed**, **{tot('lp')} pool deposits**.",
          f"- **{len(wallets['team']) + len(wallets['other'])} wallets** backed a pick, an acca or the pool; **{sum(vol.values()):,.0f} mUSDC** staked.", "",
          "| | Team wallets (keys we hold) | Other wallets | Total |", "|---|---:|---:|---:|"]
    for label, k in (("Picks (pm-AMM swaps)", "pick"), ("Accas", "acca"), ("Winnings claimed", "claim"), ("Pool deposits", "lp")):
        md.append(f"| {label} | {agg['team'][k]} | {agg['other'][k]} | {tot(k)} |")
    md.append(f"| Distinct wallets | {len(wallets['team'])} | {len(wallets['other'])} | {len(wallets['team']) + len(wallets['other'])} |")
    md.append(f"| mUSDC staked | {vol['team']:,.0f} | {vol['other']:,.0f} | {sum(vol.values()):,.0f} |")
    md += ["", "**Other wallets** are everyone whose key we don't hold: testers, visitors, and the throwaway wallets our own browser smoke tests and demo recordings create. Those can't be told apart on-chain, so read this column as an upper bound on outside users.", ""]
    if first: md += [f"Active {first:%d %b} to {last:%d %b %Y}. Transactions per day:", "", "| Day | Txs |", "|---|---:|"] + [f"| {d} | {n} |" for d, n in sorted(days.items(), key=lambda x: datetime.strptime(x[0] + ' 2026', '%a %d %b %Y'))]
    open(OUT, "w").write("\n".join(md) + "\n")
    print("\n".join(md))

if __name__ == "__main__":
    main()
