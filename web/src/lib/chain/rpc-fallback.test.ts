import { describe, expect, it } from "vitest";
import { fetchWithFallback } from "./rpc-fallback";

const fake = (byUrl: Record<string, number | "throw">) => {
  const calls: string[] = [];
  const f = (async (input: RequestInfo | URL) => {
    const u = String(input);
    calls.push(u);
    const s = byUrl[u];
    if (s === "throw") throw new Error("down");
    return new Response(JSON.stringify({ from: u }), { status: s });
  }) as typeof fetch;
  return { f, calls };
};

describe("fetchWithFallback", () => {
  it("uses the primary when it answers", async () => {
    const { f, calls } = fake({ P: 200, F: 200 });
    const r = await fetchWithFallback("F", f)("P", { method: "POST", body: "{}" });
    expect(r.status).toBe(200);
    expect(calls).toEqual(["P"]);
  });

  it("replays a rate-limited request against the fallback", async () => {
    const { f, calls } = fake({ P: 429, F: 200 });
    const r = await fetchWithFallback("F", f)("P", { method: "POST", body: "{}" });
    expect(await r.json()).toEqual({ from: "F" });
    expect(calls).toEqual(["P", "F"]);
  });

  it("returns the primary's 429 when the fallback is limited or down", async () => {
    for (const s of [429, "throw"] as const) {
      const { f } = fake({ P: 429, F: s });
      expect((await fetchWithFallback("F", f)("P", {})).status).toBe(429);
    }
  });

  it("does not fall back on other errors", async () => {
    const { f, calls } = fake({ P: 500, F: 200 });
    expect((await fetchWithFallback("F", f)("P", {})).status).toBe(500);
    expect(calls).toEqual(["P"]);
  });
});
