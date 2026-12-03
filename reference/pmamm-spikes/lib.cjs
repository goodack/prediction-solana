// Shared helpers for the pm-AMM spikes.
// CLUSTER=local (default) -> solana-test-validator started by localnet/start-validator.sh, which clones the
//   exact devnet pm-AMM program (GV1F...) + Metaplex and loads the mUSDC mint at its devnet address with the
//   mint authority patched to builder-wallet.json (so we can mint collateral).
// CLUSTER=devnet -> real devnet (needs devnet SOL in builder-wallet.json; faucet SOL drip was off on 2 Dec).
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const {
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAssociatedTokenAddressSync,
} = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const { i80f48ToNumber, priceFromReserves } = require("@pm-amm/sdk/math");

const CLUSTER = process.env.CLUSTER || "local";
const RPC =
  process.env.RPC_URL || (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "http://127.0.0.1:8899");
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const PROTOCOL_DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");

if (RPC.includes("mainnet")) throw new Error("refusing to run against mainnet");

const conn = new Connection(RPC, "confirmed");

function loadKp(name) {
  const f = path.join(__dirname, name);
  if (!fs.existsSync(f)) {
    const kp = Keypair.generate();
    fs.writeFileSync(f, JSON.stringify(Array.from(kp.secretKey)));
    return kp;
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(f, "utf8"))));
}

function clientFor(kp) {
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" });
  return PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
}

async function ensureFunds(kp, { sol = 2, usdc = 1000 } = {}) {
  if (CLUSTER !== "local") return;
  const bal = await conn.getBalance(kp.publicKey);
  if (bal < sol * LAMPORTS_PER_SOL) {
    const sig = await conn.requestAirdrop(kp.publicKey, 10 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
  }
  const builder = loadKp("builder-wallet.json"); // mint authority on the local fork
  const ata = await getOrCreateAssociatedTokenAccount(conn, builder, USDC_MINT, kp.publicKey);
  if (Number(ata.amount) < usdc * 1e6) {
    await mintTo(conn, builder, USDC_MINT, ata.address, builder, usdc * 1e6);
  }
}

async function usdcBal(owner) {
  try {
    const r = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, owner, true));
    return Number(r.value.amount) / 1e6;
  } catch {
    return 0;
  }
}

async function tokenBal(mint, owner) {
  try {
    const r = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, owner, true));
    return Number(r.value.amount) / 1e6;
  } catch {
    return 0;
  }
}

function state(m, nowSecs = Math.floor(Date.now() / 1000)) {
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - nowSecs, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  return { x, y, lZero, lEff, price: priceFromReserves(x, y, lEff), remaining: endTs - nowSecs };
}

async function txInfo(sig) {
  for (let i = 0; i < 20; i++) {
    const tx = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (tx) return { cu: tx.meta.computeUnitsConsumed, fee: tx.meta.fee, logs: tx.meta.logMessages, slot: tx.slot };
    await sleep(300);
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const explorer = (sig) =>
  CLUSTER === "devnet"
    ? `https://solscan.io/tx/${sig}?cluster=devnet`
    : `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899`;

// Chain clock (local validator clock can drift from wall clock)
async function chainNow() {
  const slot = await conn.getSlot("confirmed");
  return (await conn.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
}

// ---------------------------------------------------------------------------
// Reprice: closed-form swap that moves a market's YES price to `target`.
// Curve (paper / pm_math::reserves_from_price): with u = PhiInv(P),
//   x(P) = L_eff*(u*P + phi(u) - u),  y(P) = L_eff*(u*P + phi(u))
// USDC->YES sets y_new = y + net, so net = y(target) - y(now)   (price up)
// USDC->NO  sets x_new = x + net, so net = x(target) - x(now)   (price down)
// Gross amountIn = net / 0.98 (2% fee is skimmed off the USDC input).
// "now" reserves are re-projected onto the curve at L_eff(now): stored reserves are as of
// last_accrual_ts, and accrual keeps P constant while L_eff decays.
// ---------------------------------------------------------------------------
const { phi, capitalPhi, phiInv } = require("@pm-amm/sdk/math");
function curveXY(p, lEff) {
  const u = phiInv(p);
  return { x: lEff * (u * p + phi(u) - u), y: lEff * (u * p + phi(u)) };
}
function quoteReprice(m, target, nowSecs) {
  const lZero = i80f48ToNumber(m.lZero);
  const endTs = m.endTs.toNumber();
  const lastTs = m.lastAccrualTs.toNumber();
  const lEffLast = lZero * Math.sqrt(Math.max(endTs - lastTs, 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  const p0 = capitalPhi((y - x) / lEffLast);
  // assume execution ~2s after quote
  const lEffNow = lZero * Math.sqrt(Math.max(endTs - nowSecs - 2, 1));
  // reserves scale linearly with L_eff at a fixed price (avoids PhiInv(p0) blowing up when p0 ~ 0 or 1)
  const k = lEffNow / lEffLast;
  const now = { x: x * k, y: y * k };
  const tgt = curveXY(target, lEffNow);
  if (target > p0) {
    const net = tgt.y - now.y;
    return { p0, direction: "usdcToYes", net, amountIn: Math.ceil(net / 0.98) };
  } else {
    const net = tgt.x - now.x;
    return { p0, direction: "usdcToNo", net, amountIn: Math.ceil(net / 0.98) };
  }
}
async function reprice(client, market, target, { slippage = 0.01 } = {}) {
  const t0 = Date.now();
  const m = await client.fetchMarket(market);
  const q = quoteReprice(m, target, await chainNow());
  if (q.amountIn < 1000) return { ...q, skipped: true };
  const minOut = 0; // reprice bot cares about price, not size; bound cost via amountIn instead
  const sig = await client.send.swap(market, q.direction, q.amountIn, minOut);
  const ms = Date.now() - t0;
  const m2 = await client.fetchMarket(market);
  const lZero = i80f48ToNumber(m2.lZero);
  const lEffLast = lZero * Math.sqrt(Math.max(m2.endTs.toNumber() - m2.lastAccrualTs.toNumber(), 1));
  const pAfter = capitalPhi((i80f48ToNumber(m2.reserveNo) - i80f48ToNumber(m2.reserveYes)) / lEffLast);
  return { ...q, sig, ms, pAfter, err: pAfter - target };
}
// Exact on-chain price (uses L_eff at last accrual, which is what the reserves correspond to)
function exactPrice(m) {
  const lZero = i80f48ToNumber(m.lZero);
  const lEffLast = lZero * Math.sqrt(Math.max(m.endTs.toNumber() - m.lastAccrualTs.toNumber(), 1));
  return capitalPhi((i80f48ToNumber(m.reserveNo) - i80f48ToNumber(m.reserveYes)) / lEffLast);
}

module.exports = {
  quoteReprice, reprice, exactPrice, curveXY,
  CLUSTER, RPC, PROGRAM_ID, USDC_MINT, PROTOCOL_DAO, conn, loadKp, clientFor, ensureFunds,
  usdcBal, tokenBal, state, txInfo, sleep, explorer, chainNow,
};
