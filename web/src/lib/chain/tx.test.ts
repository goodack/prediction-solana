import { describe, expect, it } from "vitest";
import { confirmByPolling, TxError } from "./tx";

type Status = { err: unknown; confirmationStatus?: string } | null;

function fakeConn(statuses: Status[], heights: number[] = [100]) {
  let i = 0;
  let h = 0;
  return {
    calls: () => i,
    getSignatureStatuses: async () => ({ context: { slot: 1 }, value: [statuses[Math.min(i++, statuses.length - 1)]] }),
    getBlockHeight: async () => heights[Math.min(h++, heights.length - 1)],
  };
}

describe("confirmByPolling", () => {
  it("returns once the signature is confirmed", async () => {
    const c = fakeConn([null, { err: null, confirmationStatus: "processed" }, { err: null, confirmationStatus: "confirmed" }]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await confirmByPolling(c as any, "sig", 200, 0)).toEqual({ err: null });
    expect(c.calls()).toBe(3);
  });

  it("returns the on-chain error of a failed tx", async () => {
    const c = fakeConn([null, { err: { InstructionError: [0, "Custom"] }, confirmationStatus: "confirmed" }]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await confirmByPolling(c as any, "sig", 200, 0)).toEqual({ err: { InstructionError: [0, "Custom"] } });
  });

  it("gives up after the blockhash expires, without saying 'expired'", async () => {
    const c = fakeConn([null], [300]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = confirmByPolling(c as any, "sig", 200, 0);
    await expect(p).rejects.toBeInstanceOf(TxError);
    await expect(confirmByPolling(fakeConn([null], [300]) as never, "sig", 200, 0)).rejects.not.toThrow(/expired/i);
  });

  it("accepts a landing seen on the final look after expiry", async () => {
    const c = fakeConn([null, null, null, null, { err: null, confirmationStatus: "confirmed" }], [300]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await confirmByPolling(c as any, "sig", 200, 0)).toEqual({ err: null });
  });
});
