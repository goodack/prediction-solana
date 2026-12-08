/** Public devnet: rate-limited per IP, but the same chain, so any answer it gives is just as good. */
export const PUBLIC_DEVNET = "https://api.devnet.solana.com";

/**
 * A `fetch` for web3.js `Connection` that sends everything to the primary RPC and, when the
 * primary answers 429 (rate limit), replays that same request once against `fallback`.
 *
 * Why: OrbitFlare's free plan allows 10 req/s but only ~1 getProgramAccounts/s and 1 tx/s, and
 * the live loop bursts a few of each per tick. Overflowing to public devnet keeps ticks fast
 * (goal suspensions land on time) instead of web3.js backing off 0.5–8 s on every 429. If the
 * fallback is also limited or down, the primary's 429 is returned and web3.js backs off as usual.
 */
export function fetchWithFallback(fallback: string, base: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const res = await base(input, init);
    if (res.status !== 429 || !fallback) return res;
    try {
      const alt = await base(fallback, init);
      if (alt.ok) return alt;
    } catch {
      /* fall through to the primary's 429 */
    }
    return res;
  };
}
