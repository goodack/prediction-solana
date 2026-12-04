import { Connection } from "@solana/web3.js";
import * as anchorNs from "@anchor-lang/core";
import accanaIdl from "./idl/accana.json";
import pmIdl from "./idl/pm_amm.json";

// @anchor-lang/core's ESM entry lacks some named exports under tsx; fall back to default.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const anchor: any = (anchorNs as any).Program ? anchorNs : (anchorNs as any).default;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const BN: any = anchor.BN;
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function bn(v: bigint | number | string): any {
  return new anchor.BN(v.toString());
}
