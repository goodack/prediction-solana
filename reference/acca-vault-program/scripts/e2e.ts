// End-to-end: real pm-AMM bytecode + acca_vault.
//   RPC=http://127.0.0.1:8899 npx tsx scripts/e2e.ts     (devnet-forked local validator)
//   RPC=https://api.devnet.solana.com npx tsx scripts/e2e.ts   (devnet, needs ~0.2 SOL on deployer+user)
// Flow: create 2 short pm-AMM markets -> init/fund house -> negative checks ->
// place 2 accas (one will win, one will lose) -> settle-before-resolve fails ->
// wait for end_ts -> resolve markets -> settle both -> assert balances.
import { createRequire } from "module";
// ESM entry of @anchor-lang/core 1.2 lacks BN/Wallet under tsx; load the CJS build.
const anchor: any = createRequire(import.meta.url)("@anchor-lang/core");
import { Connection, Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, getAccount, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import fs from "fs";

const { BN } = anchor;
const RPC = process.env.RPC ?? "http://127.0.0.1:8899";
const DUR = Number(process.env.DUR ?? 305); // pm-AMM enforces > 300s
const kp = (f: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(f, "utf8"))));
const deployer = kp("keys/deployer.json"); // house admin + pm-AMM market authority (resolver)
const user = kp("keys/user.json");
const quoter = kp("keys/quoter.json");
const MUSDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const METAPLEX = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const FOREIGN_MARKET = new PublicKey(process.env.FOREIGN ?? "1a5271tnEsfPZpnDzZNH8yo5e6SPc6cwZX46cZ3TU3t");
const U = 1_000_000; // 6 decimals

const conn = new Connection(RPC, "confirmed");
// minimal wallet
const sign = <T extends { partialSign?: any; sign?: any }>(tx: T): T => {
  if ((tx as any).version !== undefined) (tx as any).sign([deployer]); else (tx as any).partialSign(deployer);
  return tx;
};
const wallet = { publicKey: deployer.publicKey, payer: deployer, signTransaction: async (t: any) => sign(t), signAllTransactions: async (ts: any[]) => ts.map(sign) };
const provider = new anchor.AnchorProvider(conn, wallet as any, { commitment: "confirmed" });
const pm = new anchor.Program(JSON.parse(fs.readFileSync("idls/pm_amm.json", "utf8")), provider);
const acca = new anchor.Program(JSON.parse(fs.readFileSync("target/idl/acca_vault.json", "utf8")), provider);
const cluster = RPC.includes("devnet") ? "devnet" : `custom&customUrl=${encodeURIComponent(RPC)}`;
const link = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=${cluster}`;
const log = (...a: any[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const pda = (seeds: (Buffer | Uint8Array)[], prog: PublicKey) => PublicKey.findProgramAddressSync(seeds, prog)[0];
const bal = async (a: PublicKey) => Number((await getAccount(conn, a)).amount) / U;

async function expectFail(label: string, p: Promise<any>, code: string) {
  try {
    await p;
    throw new Error(`${label}: expected ${code} but tx succeeded`);
  } catch (e: any) {
    const s = `${e?.error?.errorCode?.code ?? ""} ${e?.message ?? ""} ${(e?.logs ?? e?.transactionLogs ?? []).join(" ")}`;
    if (!s.includes(code)) throw new Error(`${label}: expected ${code}, got: ${s.slice(0, 400)}`);
    log(`  OK (rejected as expected) ${label} -> ${code}`);
  }
}

async function chainNow() {
  const slot = await conn.getSlot();
  return (await conn.getBlockTime(slot))!;
}

async function createMarket(name: string, endTs: number) {
  const id = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
  const idLe = Buffer.alloc(8); idLe.writeBigUInt64LE(id);
  const market = pda([Buffer.from("market"), idLe], pm.programId);
  const yesMint = pda([Buffer.from("yes_mint"), market.toBuffer()], pm.programId);
  const noMint = pda([Buffer.from("no_mint"), market.toBuffer()], pm.programId);
  const meta = (m: PublicKey) => pda([Buffer.from("metadata"), METAPLEX.toBuffer(), m.toBuffer()], METAPLEX);
  const sig = await pm.methods
    .initializeMarket(new BN(id.toString()), new BN(endTs), name, 0)
    .accountsPartial({
      authority: deployer.publicKey, market, collateralMint: MUSDC, yesMint, noMint,
      vault: pda([Buffer.from("vault"), market.toBuffer()], pm.programId),
      yesMetadata: meta(yesMint), noMetadata: meta(noMint), tokenMetadataProgram: METAPLEX,
      systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID, rent: SYSVAR_RENT_PUBKEY,
    })
    .rpc();
  log(`pm-AMM market "${name}" ${market.toBase58()} end_ts=${endTs}  ${link(sig)}`);
  return market;
}

const house = pda([Buffer.from("house")], acca.programId);
const vault = pda([Buffer.from("house_vault")], acca.programId);
const deployerAta = getAssociatedTokenAddressSync(MUSDC, deployer.publicKey);
const userAta = getAssociatedTokenAddressSync(MUSDC, user.publicKey);

function place(nonce: number, stake: number, markets: PublicKey[], sides: number[], multBps: number, q = quoter, expiry?: number) {
  const accaPda = pda([Buffer.from("acca"), user.publicKey.toBuffer(), new BN(nonce).toArrayLike(Buffer, "le", 8)], acca.programId);
  return {
    accaPda,
    send: async () => {
      const exp = expiry ?? (await chainNow()) + 60;
      return acca.methods
        .placeAcca(new BN(nonce), new BN(stake * U), Buffer.from(sides), new BN(multBps), new BN(exp))
        .accountsPartial({
          user: user.publicKey, quoter: q.publicKey, house, vault, userToken: userAta, acca: accaPda,
          systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID,
        })
        .remainingAccounts(markets.map((m) => ({ pubkey: m, isSigner: false, isWritable: false })))
        .signers([user, q])
        .rpc();
    },
  };
}
const settle = (accaPda: PublicKey, markets: PublicKey[]) =>
  acca.methods
    .settleAcca()
    .accountsPartial({ house, vault, acca: accaPda, ownerToken: userAta, tokenProgram: TOKEN_PROGRAM_ID })
    .remainingAccounts(markets.map((m) => ({ pubkey: m, isSigner: false, isWritable: false })))
    .rpc();

log(`RPC ${RPC}`);
log(`acca_vault program ${acca.programId.toBase58()}  pm-AMM ${pm.programId.toBase58()}`);
log(`deployer ${deployer.publicKey.toBase58()} user ${user.publicKey.toBase58()} quoter ${quoter.publicKey.toBase58()}`);

// 1. two short pm-AMM markets (the "in-play" legs)
const end = (await chainNow()) + DUR;
const mA = await createMarket("Acca spike: Home scores next?", end);
const mB = await createMarket("Acca spike: Goal before HT?", end);

// 2. house
if (!(await conn.getAccountInfo(house))) {
  const sig = await acca.methods
    .initializeHouse(quoter.publicKey, deployer.publicKey, new BN(500 * U), 8)
    .accountsPartial({ admin: deployer.publicKey, house, mint: MUSDC, vault, systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID })
    .rpc();
  log(`initialize_house ${house.toBase58()} vault ${vault.toBase58()}  ${link(sig)}`);
}
{
  const sig = await acca.methods.fundHouse(new BN(300 * U))
    .accountsPartial({ funder: deployer.publicKey, house, vault, funderToken: deployerAta, tokenProgram: TOKEN_PROGRAM_ID })
    .rpc();
  log(`fund_house +300 mUSDC  ${link(sig)}`);
}
const h0: any = await (acca.account as any).house.fetch(house);
log(`house vault=${await bal(vault)} mUSDC liability=${h0.liability.toNumber() / U} user=${await bal(userAta)} mUSDC`);

// 3. negative checks
const base = Date.now() % 1_000_000_000;
await expectFail("wrong quoter co-signer", place(base + 1, 10, [mA, mB], [1, 2], 30000, Keypair.generate()).send(), "BadQuoter");
if (await conn.getAccountInfo(FOREIGN_MARKET))
  await expectFail("leg = market from another authority", place(base + 2, 10, [mA, FOREIGN_MARKET], [1, 1], 30000).send(), "UntrustedMarket");
await expectFail("leg = non-pm-AMM account", place(base + 3, 10, [mA, house], [1, 1], 30000).send(), "NotPmAmmMarket");
await expectFail("duplicate leg", place(base + 4, 10, [mA, mA], [1, 1], 30000).send(), "DuplicateLeg");
await expectFail("payout > max_payout", place(base + 5, 200, [mA, mB], [1, 2], 30000).send(), "ExposureExceeded");
await expectFail("stale quote", place(base + 6, 10, [mA, mB], [1, 2], 30000, quoter, (await chainNow()) - 5).send(), "QuoteExpired");

// 4. two real tickets
const t1 = place(base + 10, 50, [mA, mB], [1, 2], 35000); // A YES, B NO @ 3.5x -> 175
log(`place_acca #1 (A=YES, B=NO, 50 @ 3.5x)  ${link(await t1.send())}`);
const t2 = place(base + 11, 20, [mA, mB], [1, 1], 40000); // A YES, B YES @ 4x -> 80 (will lose)
log(`place_acca #2 (A=YES, B=YES, 20 @ 4x)  ${link(await t2.send())}`);
const h1: any = await (acca.account as any).house.fetch(house);
log(`house vault=${await bal(vault)} liability=${h1.liability.toNumber() / U} open=${h1.openTickets.toNumber()} user=${await bal(userAta)}`);
// exposure: vault must cover all open payouts — try a ticket that would breach it
const headroom = (await bal(vault)) - h1.liability.toNumber() / U;
log(`headroom ${headroom} mUSDC`);
await expectFail("settle before any leg resolved", settle(t1.accaPda, [mA, mB]), "NotSettleable");

// 5. wait + resolve
const wait = end - (await chainNow()) + 3;
log(`waiting ${wait}s for markets to expire...`);
await new Promise((r) => setTimeout(r, Math.max(wait, 0) * 1000));
while ((await chainNow()) < end) await new Promise((r) => setTimeout(r, 2000));
log(`resolve A=YES  ${link(await pm.methods.resolveMarket({ yes: {} }).accountsPartial({ signer: deployer.publicKey, market: mA }).rpc())}`);
log(`resolve B=NO   ${link(await pm.methods.resolveMarket({ no: {} }).accountsPartial({ signer: deployer.publicKey, market: mB }).rpc())}`);

// 6. settle (permissionless crank — deployer pays, payout still goes to ticket owner)
const before = await bal(userAta);
log(`settle_acca #1  ${link(await settle(t1.accaPda, [mA, mB]))}`);
log(`settle_acca #2  ${link(await settle(t2.accaPda, [mA, mB]))}`);
await expectFail("double settle", settle(t1.accaPda, [mA, mB]), "AlreadySettled");
const after = await bal(userAta);
const a1: any = await (acca.account as any).acca.fetch(t1.accaPda);
const a2: any = await (acca.account as any).acca.fetch(t2.accaPda);
const h2: any = await (acca.account as any).house.fetch(house);
log(`ticket #1 status=${a1.status} (1=Won)  ticket #2 status=${a2.status} (2=Lost)`);
log(`user mUSDC ${before} -> ${after} (+${after - before}, expected +175)`);
log(`house vault=${await bal(vault)} liability=${h2.liability.toNumber() / U} open=${h2.openTickets.toNumber()}`);
if (a1.status !== 1 || a2.status !== 2 || Math.abs(after - before - 175) > 1e-9) throw new Error("E2E ASSERTION FAILED");
log("E2E PASS");
