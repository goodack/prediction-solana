import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketState } from "./pmamm";
import { historyFinal, inProofScope, isRateLimited, LOOKBACK_SECS, OutOfTime, Pacer } from "./history";

const NOW = 1_800_000_000;
const mk = (kind: string, extra: Partial<MarketState> = {}) =>
  ({ address: "m", parsed: { eventId: "e", kind, label: "" }, startTs: NOW - 3600, resolved: true, suspended: false, ...extra }) as unknown as MarketState;

describe("inProofScope", () => {
  it("takes stopped in-play markets in the window", () => {
    expect(inProofScope(mk("GW:1"), NOW)).toBe(true);
    expect(inProofScope(mk("GW:1", { resolved: false, suspended: true }), NOW)).toBe(true);
  });
  it("skips pre-match, still-open and old markets", () => {
    expect(inProofScope(mk("1X2:H"), NOW)).toBe(false);
    expect(inProofScope(mk("GW:1", { resolved: false, suspended: false }), NOW)).toBe(false);
    expect(inProofScope(mk("GW:1", { startTs: NOW - LOOKBACK_SECS - 1 }), NOW)).toBe(false);
  });
});

describe("historyFinal", () => {
  it("is final once settled or suspended", () => {
    expect(historyFinal(mk("GW:1"), { bets: [] })).toBe(true);
    expect(historyFinal(mk("GW:1", { resolved: false, suspended: true }), { bets: [], suspend: { ts: 1, sig: "s" } })).toBe(true);
    expect(historyFinal(mk("GW:1", { resolved: false, suspended: true }), { bets: [] })).toBe(false);
  });
});

describe("isRateLimited", () => {
  it("spots 429s however web3.js words them", () => {
    expect(isRateLimited(new Error("429 Too Many Requests"))).toBe(true);
    expect(isRateLimited(new Error("failed to get transactions: Too many requests for a specific RPC call"))).toBe(true);
    expect(isRateLimited(new Error("Transaction history is not available from this node"))).toBe(false);
  });
});

describe("Pacer", () => {
  beforeEach(() => vi.useFakeTimers({ now: 0 }));
  afterEach(() => vi.useRealTimers());

  it("spaces calls per method, counting batch items", async () => {
    const p = new Pacer(2); // 2/s → 500 ms per item
    const done: [string, number][] = [];
    const go = (k: string, n = 1) => p.take(k, n).then(() => done.push([k, Date.now()]));
    void go("tx", 3); // now, then holds tx for 1.5 s
    void go("tx");
    void go("sigs"); // another method isn't held up
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toEqual([["tx", 0], ["sigs", 0], ["tx", 1_500]]);
  });

  it("holds every method after a backoff", async () => {
    const p = new Pacer(10);
    p.backoff(3_000);
    let at = -1;
    void p.take("sigs").then(() => (at = Date.now()));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(at).toBe(3_000);
  });
});

describe("Pacer deadlines", () => {
  beforeEach(() => vi.useFakeTimers({ now: 0 }));
  afterEach(() => vi.useRealTimers());

  it("refuses a slot it can't give before the deadline, without reserving it", async () => {
    const p = new Pacer(1);
    await p.take("tx"); // slot at 0, next at 1 s
    await expect(p.take("tx", 1, 500)).rejects.toBeInstanceOf(OutOfTime);
    let at = -1;
    void p.take("tx", 1, 2_000).then(() => (at = Date.now())); // the refused call didn't push this back
    await vi.advanceTimersByTimeAsync(1_000);
    expect(at).toBe(1_000);
  });
});
