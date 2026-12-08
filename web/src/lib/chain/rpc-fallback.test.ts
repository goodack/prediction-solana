import { describe, expect, it } from "vitest";
import { fetchWithFallback, methodsOf } from "./rpc-fallback";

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

  it("falls back on 5xx and dropped connections, not on other errors", async () => {
    for (const s of [502, "throw"] as const) {
      const { f, calls } = fake({ P: s, F: 200 });
      expect((await fetchWithFallback("F", f)("P", {})).status).toBe(200);
      expect(calls).toEqual(["P", "F"]);
    }
    const { f, calls } = fake({ P: 400, F: 200 });
    expect((await fetchWithFallback("F", f)("P", {})).status).toBe(400);
    expect(calls).toEqual(["P"]);
  });

  it("rethrows the primary's error when both are unreachable", async () => {
    const { f } = fake({ P: "throw", F: "throw" });
    await expect(fetchWithFallback("F", f)("P", {})).rejects.toThrow("down");
  });

  it("sends calls the primary can't serve straight to the fallback, batches included", async () => {
    for (const body of [JSON.stringify({ method: "getTokenAccountsByOwner" }), JSON.stringify([{ method: "getTransaction" }, { method: "getTransaction" }])]) {
      const { f, calls } = fake({ P: 200, F: 200 });
      await fetchWithFallback("F", f)("P", { method: "POST", body });
      expect(calls).toEqual(["F"]);
    }
  });

  it("uses the primary for those calls if the fallback is down", async () => {
    const { f, calls } = fake({ P: 200, F: "throw" });
    const r = await fetchWithFallback("F", f)("P", { method: "POST", body: JSON.stringify({ method: "getSignaturesForAddress" }) });
    expect(r.status).toBe(200);
    expect(calls).toEqual(["F", "P"]);
  });

  it("keeps everything on the primary when there is no fallback", async () => {
    const { f, calls } = fake({ P: 200 });
    await fetchWithFallback("", f)("P", { method: "POST", body: JSON.stringify({ method: "getTransaction" }) });
    expect(calls).toEqual(["P"]);
  });
});

describe("methodsOf", () => {
  it("reads single and batched JSON-RPC bodies", () => {
    expect(methodsOf(JSON.stringify({ method: "getSlot" }))).toEqual(["getSlot"]);
    expect(methodsOf(JSON.stringify([{ method: "a" }, { method: "b" }]))).toEqual(["a", "b"]);
    expect(methodsOf("not json")).toEqual([]);
    expect(methodsOf(undefined)).toEqual([]);
  });
});
