import { Connection } from "@solana/web3.js";
import * as anchorNs from "@anchor-lang/core";
import accanaIdl from "./idl/accana.json";
import pmIdl from "./idl/pm_amm.json";

// @anchor-lang/core's ESM entry lacks some named exports under tsx; fall back to default.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const anchor: any = (anchorNs as any).Program ? anchorNs : (anchorNs as any).default;

export const BN = anchor.BN as typeof import("bn.js");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyProgram = any;

const cache = new WeakMap<Connection, { accana: AnyProgram; pm: AnyProgram }>();

export function programs(conn: Connection): { accana: AnyProgram; pm: AnyProgram } {
  let p = cache.get(conn);
  if (!p) {
    const provider = { connection: conn };
    p = {
      accana: new anchor.Program(accanaIdl, provider),
      pm: new anchor.Program(pmIdl, provider),
    };
    cache.set(conn, p);
  }
  return p;
}

export function bn(v: bigint | number | string): InstanceType<typeof import("bn.js")> {
  return new anchor.BN(v.toString());
}
