/** Public devnet: rate-limited per IP, but the same chain, so any answer it gives is just as good. */
export const PUBLIC_DEVNET = "https://api.devnet.solana.com";

/**
 * Methods sent straight to the fallback. OrbitFlare's free devnet doesn't serve them:
 * history (getSignaturesForAddress, getTransaction → -32011) and token-owner scans
 * (getTokenAccountsByOwner hangs ~20 s, then "scan aborted"). Measured 8 Dec 2026.
 */
export const FALLBACK_METHODS = new Set(["getTokenAccountsByOwner", "getSignaturesForAddress", "getTransaction", "getBlock"]);

/** JSON-RPC method names in a request body (web3.js batches send an array). */
export function methodsOf(body: unknown): string[] {
  if (typeof body !== "string") return [];
  try {
    const j = JSON.parse(body);
    return (Array.isArray(j) ? j : [j]).map((x) => String(x?.method ?? ""));
  } catch {
    return [];
  }
}

/**
 * A `fetch` for web3.js `Connection`: requests go to the primary RPC, except that
 * - calls the primary can't serve (`FALLBACK_METHODS`) go straight to `fallback`, and
 * - a 429 (rate limit), 5xx or dropped connection from the primary is replayed once against `fallback`.
 *
 * Why: OrbitFlare's free plan allows 10 req/s but only ~1 getProgramAccounts/s and 1 tx/s, and
 * the live loop bursts a few of each per tick. Overflowing to public devnet keeps ticks fast
 * (goal suspensions land on time) instead of web3.js backing off 0.5–8 s on every 429. If the
 * fallback is also limited or down, the primary's answer is returned and web3.js backs off as usual.
 */
export function fetchWithFallback(fallback: string, base: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    if (fallback && methodsOf(init?.body).some((m) => FALLBACK_METHODS.has(m))) {
      try {
        return await base(fallback, init);
      } catch {
        /* public devnet down: try the primary after all */
      }
    }
    let res: Response;
    try {
      res = await base(input, init);
    } catch (e) {
      // dropped connection ("other side closed"): same request on the fallback (a re-sent signed
      // transaction is harmless, it has the same signature)
      if (!fallback) throw e;
      return base(fallback, init).catch(() => Promise.reject(e));
    }
    if ((res.status !== 429 && res.status < 500) || !fallback) return res;
    try {
      const alt = await base(fallback, init);
      if (alt.ok) return alt;
    } catch {
      /* fall through to the primary's answer */
    }
    return res;
  };
}
