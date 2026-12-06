/**
 * Synthetic weekend: real devnet wallets placing real bets through the PRODUCTION relay (the
 * same path as a browser), a ledger of what each bet should pay, and an independent verifier.
 *
 *   npx tsx scripts/weekend.ts place   [--base https://accana.vercel.app] [--day 2026-12-05]
 *   npx tsx scripts/weekend.ts cashout [--day 2026-12-05]  # cash-out scenarios (some now, some held for in play)
 *   npx tsx scripts/weekend.ts inplay  [--minutes 120]     # goal-window bets + in-play cash outs on live matches
 *   npx tsx scripts/weekend.ts verify                       # after full time: check + collect (and check cash outs)
 *
 * Wallet keys: ~/.config/matchday/keys/synth/*.json (never committed).
 * Ledger:      docs/evidence/weekend/ledger.json (public keys + tx signatures only).
 */
import fs from "fs";
import os from "os";
import path from "path";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import * as A from "../src/lib/chain/accana";
import { MUSDC } from "../src/lib/chain/config";
import * as P from "../src/lib/chain/pda";
import { fetchMarket } from "../src/lib/chain/pmamm";
import { fetchEvent } from "../src/lib/feeds/espn";
import { parseFixtureId } from "../src/lib/leagues";
import type { StateView, FixtureView, MarketView, MeView } from "../src/lib/state-types";
import { rpcUrl } from "./lib";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = arg("--base", "https://accana.vercel.app");
const CMD = process.argv[2] ?? "place";
const KEYDIR = path.join(os.homedir(), ".config/matchday/keys/synth");
const LEDGER = path.join(__dirname, "../../docs/evidence/weekend/ledger.json");
const conn = new Connection(rpcUrl(), "confirmed");

// ------------------------------------------------------------------ ledger

interface LegRef {
  market: string;
  fixtureId: string;
  kind: string;
  label: string;
  side: "yes" | "no";
  pick: string;
}
interface BetRecord {
  id: string;
  wallet: string;
  persona: string;
  type: "single" | "acca" | "lp";
  placedAt: string;
  stake: number;
  legs: LegRef[];
  odds?: number; // shown decimal odds (single) or locked odds (acca)
  shares?: number; // outcome tokens received (single)
  payout?: number; // locked payout (acca)
  acca?: string; // acca account
  system?: string; // full-cover family
  sig?: string;
  error?: string;
  /** Cash-out scenario: "now" (straight after placing), "inplay" (once a leg is in play), "gw" (goal window, a minute later). */
  plan?: "now" | "inplay" | "gw";
  cashOut?: { at: string; expect?: number; got?: number; via?: "amm" | "house"; inPlay?: boolean; minute?: string; sig?: string; error?: string };
}
interface Ledger {
  created: string;
  base: string;
  wallets: Record<string, string>; // persona -> pubkey
  bets: BetRecord[];
}
const load = (): Ledger => (fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : { created: new Date().toISOString(), base: BASE, wallets: {}, bets: [] });
const save = (l: Ledger) => {
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
  fs.writeFileSync(LEDGER, JSON.stringify(l, null, 2));
};

// ------------------------------------------------------------------ wallets + relay

function wallet(persona: string): Keypair {
  fs.mkdirSync(KEYDIR, { recursive: true, mode: 0o700 });
  const f = path.join(KEYDIR, `${persona}.json`);
  if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify(Array.from(Keypair.generate().secretKey)), { mode: 0o600 });
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(f, "utf8"))));
}

async function post<T>(url: string, body: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(BASE + url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    // the relay rate-limits each wallet (20 builds/min): back off and retry like a patient user
    if (r.status === 429 && attempt < 6) {
      await new Promise((res) => setTimeout(res, 10_000));
      continue;
    }
    if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
    return j as T;
  }
}

/** Exactly what the browser does: build on the server, sign with the wallet, relay. */
async function signAndSend(kp: Keypair, body: Record<string, unknown>): Promise<string> {
  const built = await post<{ tx: string; meta: unknown; token: string }>("/api/tx/build", { ...body, user: kp.publicKey.toBase58() });
  const tx = Transaction.from(Buffer.from(built.tx, "base64"));
  tx.partialSign(kp);
  const { sig } = await post<{ sig: string }>("/api/tx/send", { tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), meta: built.meta, token: built.token });
  return sig;
}

async function usdc(owner: PublicKey): Promise<number> {
  const r = await conn.getTokenAccountBalance(P.ata(MUSDC, owner)).catch(() => null);
  return r ? Number(r.value.amount) / 1e6 : 0;
}

async function fund(kp: Keypair, min: number) {
  if ((await usdc(kp.publicKey)) >= min) return;
  const f = await fetch("https://pm-amm-devnet.vercel.app/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: kp.publicKey.toBase58(), role: "player" }) })
    .then((r) => r.json())
    .catch(() => ({}));
  if (!f.ok) await post("/api/fund", { user: kp.publicKey.toBase58() }).catch((e) => console.log("  fund fallback failed:", (e as Error).message));
  for (let i = 0; i < 20 && (await usdc(kp.publicKey)) < Math.min(min, 50); i++) await new Promise((r) => setTimeout(r, 1500));
}

// ------------------------------------------------------------------ market helpers

const state = async (): Promise<StateView> => (await fetch(BASE + "/api/state")).json();

function pickName(f: FixtureView, m: MarketView, side: "yes" | "no"): string {
  if (m.kind === "1X2:H" || m.kind === "ML:H") return f.home.short;
  if (m.kind === "1X2:A" || m.kind === "ML:A") return f.away.short;
  if (m.kind === "1X2:D") return `Draw (${f.home.short} v ${f.away.short})`;
  if (m.kind === "OU25") return side === "yes" ? "Over 2.5" : "Under 2.5";
  if (m.kind === "TOT") return `${side === "yes" ? "Over" : "Under"} ${m.label}`;
  if (m.window) return `${side === "yes" ? "Goal" : "No goal"} ${m.window.start}-${m.window.end}'`;
  return m.kind;
}

function leg(f: FixtureView, kind: string, side: "yes" | "no" = "yes"): LegRef | null {
  const m = f.markets.find((x) => x.kind === kind && x.status === "open");
  if (!m) return null;
  return { market: m.address, fixtureId: f.id, kind, label: m.label, side, pick: pickName(f, m, side) };
}

const favourite = (f: FixtureView): string => {
  const h = f.markets.find((m) => m.kind === "1X2:H" || m.kind === "ML:H")?.price ?? 0;
  const a = f.markets.find((m) => m.kind === "1X2:A" || m.kind === "ML:A")?.price ?? 0;
  const pre = f.markets.some((m) => m.kind.startsWith("ML:")) ? "ML:" : "1X2:";
  return pre + (h >= a ? "H" : "A");
};

async function single(l: Ledger, persona: string, kp: Keypair, lg: LegRef | null, stake: number) {
  if (!lg) return;
  const rec: BetRecord = { id: `${persona}-${l.bets.length}`, wallet: kp.publicKey.toBase58(), persona, type: "single", placedAt: new Date().toISOString(), stake, legs: [lg] };
  const mint = lg.side === "yes" ? P.yesMint(new PublicKey(lg.market)) : P.noMint(new PublicKey(lg.market));
  const before = await conn.getTokenAccountBalance(P.ata(mint, kp.publicKey)).then((r) => Number(r.value.amount) / 1e6).catch(() => 0);
  try {
    rec.sig = await signAndSend(kp, { kind: "single", market: lg.market, side: lg.side, amount: stake });
    const after = await conn.getTokenAccountBalance(P.ata(mint, kp.publicKey)).then((r) => Number(r.value.amount) / 1e6).catch(() => 0);
    rec.shares = +(after - before).toFixed(6);
    rec.odds = +(rec.shares / stake).toFixed(3);
    console.log(`  ✓ ${persona}: single ${lg.pick} ${stake} → ${rec.shares} shares (returns ${rec.shares})`);
  } catch (e) {
    rec.error = (e as Error).message;
    console.log(`  ✗ ${persona}: single ${lg.pick}: ${rec.error}`);
  }
  l.bets.push(rec);
  save(l);
}

async function acca(l: Ledger, persona: string, kp: Keypair, legs: (LegRef | null)[], stake: number, system?: string) {
  const ls = legs.filter(Boolean) as LegRef[];
  if (ls.length < 2) return;
  const rec: BetRecord = { id: `${persona}-${l.bets.length}`, wallet: kp.publicKey.toBase58(), persona, type: "acca", placedAt: new Date().toISOString(), stake, legs: ls, system };
  try {
    const q = await post<{ quote: { offeredDecimal: number; payout: number; nonce: string }; sig: string }>("/api/acca/quote", {
      user: kp.publicKey.toBase58(),
      legs: ls.map((x) => ({ market: x.market, side: x.side === "yes" ? 1 : 2 })),
      stake,
    });
    rec.sig = await signAndSend(kp, { kind: "acca", quote: q.quote, sig: q.sig });
    rec.odds = q.quote.offeredDecimal;
    rec.payout = q.quote.payout / 1e6;
    rec.acca = P.accaPda(kp.publicKey, BigInt(q.quote.nonce)).toBase58();
    console.log(`  ✓ ${persona}: ${system ?? `${ls.length}-fold`} ${ls.map((x) => x.pick).join(" + ")} ${stake} @ ${rec.odds} → ${rec.payout}`);
  } catch (e) {
    rec.error = (e as Error).message;
    console.log(`  ✗ ${persona}: acca ${ls.map((x) => x.pick).join(" + ")}: ${rec.error}`);
  }
  l.bets.push(rec);
  save(l);
}

function combos<T>(xs: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (xs.length < k) return [];
  const [h, ...t] = xs;
  return [...combos(t, k - 1).map((c) => [h, ...c]), ...combos(t, k)];
}

// ------------------------------------------------------------------ cash out

const meOf = async (kp: Keypair): Promise<MeView> => (await fetch(`${BASE}/api/me?w=${kp.publicKey.toBase58()}`)).json();

/** Cash a bet out exactly as the app does: read the value from /api/me, then build/sign/relay with it. */
async function cashOut(l: Ledger, b: BetRecord, kp: Keypair, note = ""): Promise<boolean> {
  const me = await meOf(kp);
  const co =
    b.type === "acca"
      ? me.accas.find((a) => a.address === b.acca)?.cashOut
      : me.positions.find((p) => p.market === b.legs[0].market && p.side === b.legs[0].side)?.cashOut;
  const at = new Date().toISOString();
  if (!co?.available) {
    console.log(`  … ${b.persona}: cash out ${b.legs.map((x) => x.pick).join(" + ")} not available yet (${co ? co.reason : "no open bet"})`);
    return false;
  }
  const pre = await usdc(kp.publicKey);
  try {
    const sig =
      b.type === "acca"
        ? await signAndSend(kp, { kind: "cashout_acca", acca: b.acca, expect: co.value })
        : await signAndSend(kp, { kind: "cashout_single", market: b.legs[0].market, side: b.legs[0].side, expect: co.value });
    const got = +((await usdc(kp.publicKey)) - pre).toFixed(6);
    b.cashOut = { at, expect: co.value, got, via: co.via, inPlay: co.inPlay, minute: note, sig };
    console.log(`  ✓ ${b.persona}: cashed out ${b.type} ${b.legs.map((x) => x.pick).join(" + ")} (stake ${b.stake}) for ${got} [shown ${co.value}, ${co.via}${co.inPlay ? ", in play" : ""}${note ? `, ${note}` : ""}]`);
  } catch (e) {
    b.cashOut = { at, expect: co.value, via: co.via, inPlay: co.inPlay, minute: note, error: (e as Error).message };
    console.log(`  ✗ ${b.persona}: cash out ${b.legs.map((x) => x.pick).join(" + ")}: ${b.cashOut.error}`);
  }
  save(l);
  return true;
}

/**
 * Cash-out scenarios on one day's fixtures, from a dedicated wallet:
 *   before kick-off  a single sold back to the AMM; a double bought back by the pool
 *   held for in play a match-result single (pool buy-back after ~15'), a double with a leg in play
 *                    (`inplay` cashes these out; it also cashes out goal-window bets a minute in)
 */
async function cashoutPlace() {
  const l = load();
  const day = arg("--day", "2026-12-05");
  const s = await state();
  const E = s.fixtures.filter((f) => f.phase === "pre" && f.kickoff.startsWith(day) && !f.replay && f.league === "epl" && f.markets.some((m) => m.status === "open"));
  console.log(`${E.length} EPL fixtures with open markets on ${day}`);
  if (E.length < 3) throw new Error("need at least 3 open EPL fixtures");
  const at = (i: number) => E[i % E.length];
  const kp = wallet(`cashout-${day}`);
  const persona = `cashout-${day}`;
  l.wallets[persona] = kp.publicKey.toBase58();
  await fund(kp, 80);
  console.log(`${persona} ${kp.publicKey.toBase58()} ${await usdc(kp.publicKey)} mUSDC`);
  const last = () => l.bets[l.bets.length - 1];
  const mark = (plan: BetRecord["plan"]) => {
    const b = last();
    if (b?.persona === persona && b.sig) b.plan = plan;
    save(l);
    return b?.sig ? b : null;
  };

  // before kick-off: single → AMM sale
  await single(l, persona, kp, leg(E[0], "1X2:D"), 10);
  const s1 = mark("now");
  // before kick-off: double → pool buy-back
  await acca(l, persona, kp, [leg(at(1), favourite(at(1))), leg(at(2), favourite(at(2)))], 5);
  const a1 = mark("now");
  // held for in play
  await single(l, persona, kp, leg(at(3), favourite(at(3))), 10);
  mark("inplay");
  await acca(l, persona, kp, [leg(E[0], favourite(E[0])), leg(E[E.length - 1], "OU25", "yes")], 5);
  mark("inplay");

  await new Promise((r) => setTimeout(r, 6_000)); // let /api/me see the new positions
  for (const b of [s1, a1]) if (b) await cashOut(l, b, kp, "before kick-off");
}

// ------------------------------------------------------------------ commands

async function place() {
  const l = load();
  const day = arg("--day", "2026-12-05");
  const s = await state();
  const fixtures = s.fixtures.filter((f) => f.phase === "pre" && f.kickoff.startsWith(day) && f.markets.some((m) => m.status === "open") && !f.replay);
  const epl = fixtures.filter((f) => f.league === "epl");
  console.log(`${fixtures.length} fixtures with open markets on ${day} (${epl.length} EPL)`);

  // open betting on one US game on the same day, to exercise on-demand markets
  const us = s.fixtures.find((f) => ["nba", "nhl"].includes(f.league) && f.phase === "pre" && f.kickoff.startsWith(day) && f.markets.length === 0);
  if (us) {
    try {
      await post("/api/markets/open", { fixtureId: us.id });
      console.log(`opened betting on ${us.home.short} v ${us.away.short} (${us.league})`);
    } catch (e) {
      console.log(`open ${us.id}: ${(e as Error).message}`);
    }
  }
  const s2 = await state();
  const byId = (id: string) => s2.fixtures.find((f) => f.id === id)!;
  const E = epl.map((f) => byId(f.id));
  const usF = us ? byId(us.id) : undefined;

  const personas = ["singles", "draws-unders", "acca", "full-cover", "multisport", "lp"];
  for (const p of personas) {
    const kp = wallet(p);
    l.wallets[p] = kp.publicKey.toBase58();
    await fund(kp, 100);
    console.log(`${p} ${kp.publicKey.toBase58()} ${await usdc(kp.publicKey)} mUSDC`);
  }
  save(l);

  // 1. singles: the favourite in three EPL games + Over 2.5 in the big one
  const w1 = wallet("singles");
  for (const f of E.slice(0, 3)) await single(l, "singles", w1, leg(f, favourite(f)), 10);
  if (E[0]) await single(l, "singles", w1, leg(E[0], "OU25", "yes"), 5);

  // 2. draws and unders
  const w2 = wallet("draws-unders");
  for (const f of E.slice(1, 4)) await single(l, "draws-unders", w2, leg(f, "1X2:D"), 5);
  for (const f of E.slice(4, 6)) await single(l, "draws-unders", w2, leg(f, "OU25", "no"), 5);

  // 3. accumulators: 4-fold of favourites + a double
  const w3 = wallet("acca");
  await acca(l, "acca", w3, E.slice(0, 4).map((f) => leg(f, favourite(f))), 5);
  await acca(l, "acca", w3, [E[4] && leg(E[4], favourite(E[4])), E[5] && leg(E[5], "OU25", "yes")], 5);

  // 4. full cover: a Yankee on four EPL favourites (6 doubles, 4 trebles, a 4-fold) at 1 per bet
  const w4 = wallet("full-cover");
  const yankeeLegs = E.slice(2, 6).map((f) => leg(f, favourite(f))).filter(Boolean) as LegRef[];
  for (const k of [2, 3, 4]) for (const c of combos(yankeeLegs, k)) await acca(l, "full-cover", w4, c, 1, "Yankee");

  // 5. multi-sport: moneyline + total on the US game, and a cross-sport double
  const w5 = wallet("multisport");
  if (usF) {
    await single(l, "multisport", w5, leg(usF, favourite(usF)), 10);
    await single(l, "multisport", w5, leg(usF, "TOT", "yes"), 5);
    if (E[0]) await acca(l, "multisport", w5, [leg(E[0], favourite(E[0])), leg(usF, favourite(usF))], 5);
  }

  // 6. an LP joins the house
  const w6 = wallet("lp");
  const rec: BetRecord = { id: `lp-${l.bets.length}`, wallet: w6.publicKey.toBase58(), persona: "lp", type: "lp", placedAt: new Date().toISOString(), stake: 50, legs: [] };
  try {
    rec.sig = await signAndSend(w6, { kind: "lp_deposit", amount: 50 });
    console.log(`  ✓ lp: deposit 50 queued for the next epoch`);
  } catch (e) {
    rec.error = (e as Error).message;
    console.log(`  ✗ lp: ${rec.error}`);
  }
  l.bets.push(rec);
  save(l);
  const ok = l.bets.filter((b) => b.sig).length;
  console.log(`\nledger: ${ok} placed, ${l.bets.length - ok} failed → ${LEDGER}`);
}

/** Bet on open goal windows of live matches for a while (exercises the 5 s bet delay). */
async function inplay() {
  const l = load();
  const until = Date.now() + Number(arg("--minutes", "120")) * 60_000;
  const kp = wallet("inplay");
  l.wallets.inplay = kp.publicKey.toBase58();
  await fund(kp, 100);
  const seen = new Set(l.bets.map((b) => b.legs[0]?.market));
  while (Date.now() < until) {
    const s = await state();
    for (const f of s.fixtures.filter((x) => x.phase === "1H" || x.phase === "2H")) {
      const w = f.markets.find((m) => m.kind.startsWith("GW:") && m.status === "open" && !seen.has(m.address));
      if (!w) continue;
      seen.add(w.address);
      await single(l, "inplay", kp, { market: w.address, fixtureId: f.id, kind: w.kind, label: w.label, side: Math.random() < 0.5 ? "yes" : "no", pick: "" } as LegRef, 3);
      const last = l.bets[l.bets.length - 1];
      last.legs[0].pick = pickName(f, w, last.legs[0].side);
      // one goal-window bet per match is cashed out (AMM sale in play) on the next pass
      if (last.sig && !l.bets.some((b) => b.plan === "gw" && b.legs[0].fixtureId === f.id)) last.plan = "gw";
      save(l);
    }
    // in-play cash outs: goal-window bets a pass after placing; held bets once a leg is ≥ 15' in
    const live = new Map(s.fixtures.map((f) => [f.id, f]));
    for (const b of l.bets.filter((x) => x.sig && !x.cashOut?.sig && (x.plan === "gw" || x.plan === "inplay"))) {
      if (b.cashOut?.error && Date.now() - new Date(b.cashOut.at).getTime() < 120_000) continue; // back off after a refusal
      const fx = b.legs.map((g) => live.get(g.fixtureId)).filter(Boolean) as FixtureView[];
      const ready = b.plan === "gw" ? Date.now() - new Date(b.placedAt).getTime() > 50_000 : fx.some((f) => f.phase === "HT" || ((f.phase === "1H" || f.phase === "2H") && f.minute >= 15));
      if (!ready) continue;
      const f = fx.find((x) => ["1H", "HT", "2H"].includes(x.phase));
      const ok = await cashOut(l, b, wallet(b.persona), f ? `${f.home.short} v ${f.away.short} ${f.clock} ${f.score.home}-${f.score.away}` : "");
      if (!ok && b.plan === "gw") b.plan = undefined; // the window closed first: nothing to cash out
    }
    await new Promise((r) => setTimeout(r, 20_000));
  }
}

/** Expected outcome of a leg from the final score, worked out independently of the chain. */
function expected(kind: string, label: string, h: number, a: number, goals: { minute: number; display: string }[]): boolean | null {
  if (kind === "1X2:H" || kind === "ML:H") return h > a;
  if (kind === "1X2:A" || kind === "ML:A") return a > h;
  if (kind === "1X2:D") return h === a;
  if (kind === "OU25") return h + a >= 3;
  if (kind === "TOT") return h + a > Number(label);
  const m = label.match(/^(\d+)-(\d+)@/);
  if (kind.startsWith("GW:") && m) {
    const [s, e] = [Number(m[1]), Number(m[2])];
    return goals.some((g) => {
      const added = Number(g.display.match(/\+(\d+)/)?.[1] ?? 0);
      const first = g.minute <= 45;
      const tl = g.minute === 45 && added ? 45 + Math.min(added, 2) : g.minute === 90 && added ? 90 + Math.min(added, 3) : g.minute;
      if (e === 45) return first && tl >= s;
      if (e === 90) return !first && tl >= s;
      return tl >= s && tl < e && (e <= 45 ? first : !first);
    });
  }
  return null;
}

async function verify() {
  const l = load();
  const results = new Map<string, { h: number; a: number; goals: { minute: number; display: string }[]; final: boolean }>();
  const rows: string[] = [];
  let pass = 0, fail = 0, pending = 0;
  for (const b of l.bets.filter((x) => x.sig && x.type !== "lp")) {
    const legOk: string[] = [];
    let allKnown = true;
    let won = true;
    for (const g of b.legs) {
      if (!results.has(g.fixtureId)) {
        const { code, espnId } = parseFixtureId(g.fixtureId);
        const f = await fetchEvent(espnId, code ?? "epl");
        results.set(g.fixtureId, { h: f?.score.home ?? 0, a: f?.score.away ?? 0, goals: f?.goals ?? [], final: f?.phase === "FT" });
      }
      const r = results.get(g.fixtureId)!;
      const m = await fetchMarket(conn, new PublicKey(g.market));
      if (!r.final || !m?.resolved) {
        allKnown = false;
        legOk.push(`${g.pick}: pending`);
        continue;
      }
      const yes = expected(g.kind, g.label, r.h, r.a, r.goals);
      const wantSide = yes ? 1 : 2;
      const legWon = (m.winningSide === 1) === (g.side === "yes");
      if (m.winningSide !== wantSide) legOk.push(`${g.pick}: ✗ chain says ${m.winningSide === 1 ? "YES" : "NO"}, ESPN ${r.h}-${r.a} says ${yes ? "YES" : "NO"}`);
      else legOk.push(`${g.pick}: ${legWon ? "won" : "lost"} ✓`);
      won = won && legWon;
    }
    let status = "pending";
    let check = true;
    const kp = wallet(b.persona);
    if (b.cashOut?.sig) {
      // Cashed out: the money arrived (within the 3% slippage allowance of what the app showed)
      // and the chain agrees: acca status CashedOut with payout = amount paid; single shares gone.
      const c = b.cashOut;
      let chainOk = true;
      if (b.type === "acca") {
        const acc = await A.fetchAllAccas(conn).then((xs) => xs.find((x: { publicKey: PublicKey }) => x.publicKey.toBase58() === b.acca));
        chainOk = acc?.account.status === 3 && Math.abs(acc.account.payout.toNumber() / 1e6 - (c.got ?? 0)) < 0.000001;
      }
      const okAmt = (c.got ?? 0) >= (c.expect ?? 0) * 0.97 - 0.000001;
      const ok = chainOk && okAmt;
      if (ok) pass++;
      else fail++;
      rows.push(`| ${b.persona} | ${b.type} cash out${c.inPlay ? " (in play)" : ""} | ${b.legs.map((x) => x.pick).join(" + ")} | ${b.stake} | ${b.odds ?? ""} | cashed out ${c.got} via ${c.via === "amm" ? "AMM sale" : "house buy-back"} (shown ${c.expect}${c.minute ? `, ${c.minute}` : ""})${chainOk ? "" : ", chain disagrees"} | ${ok ? "✅" : "❌"} |`);
      continue;
    }
    if (allKnown && b.type === "single") {
      status = won ? `won ${b.shares}` : "lost";
      if (won) {
        const pre = await usdc(kp.publicKey);
        try {
          await signAndSend(kp, { kind: "claim", market: b.legs[0].market });
          let got = 0;
          for (let i = 0; i < 10 && got < 0.000001; i++) {
            got = (await usdc(kp.publicKey)) - pre; // RPC nodes can lag the confirmed claim by a few seconds
            if (got < 0.000001) await new Promise((r) => setTimeout(r, 1500));
          }
          check = Math.abs(got - (b.shares ?? 0)) < 0.01;
          status += ` → collected ${got.toFixed(3)}`;
        } catch (e) {
          const msg = (e as Error).message;
          check = /Nothing to collect/.test(msg); // already collected
          status += ` → ${msg}`;
        }
      }
    } else if (allKnown && b.type === "acca") {
      const acc = await A.fetchAllAccas(conn).then((xs) => xs.find((x: { publicKey: PublicKey }) => x.publicKey.toBase58() === b.acca));
      const st = acc?.account.status; // 0 open, 1 won, 2 lost
      const want = won ? 1 : 2;
      check = st === want;
      status = `${won ? `won ${b.payout}` : "lost"} (chain: ${st === 1 ? "won" : st === 2 ? "lost" : "open"})`;
    }
    const legsBad = legOk.some((x) => x.includes("✗"));
    if (!allKnown) pending++;
    else if (check && !legsBad) pass++;
    else fail++;
    rows.push(`| ${b.persona} | ${b.type}${b.system ? ` (${b.system})` : ""} | ${b.legs.map((x) => x.pick).join(" + ")} | ${b.stake} | ${b.odds ?? ""} | ${status} | ${!allKnown ? "…" : check && !legsBad ? "✅" : "❌"} |`);
  }
  const lp = l.bets.filter((b) => b.type === "lp" && b.sig);
  const lpRows: string[] = [];
  for (const b of lp) {
    const pos = await A.fetchLpPosition(conn, new PublicKey(b.wallet));
    lpRows.push(`- ${b.wallet.slice(0, 6)}…: deposited ${b.stake}; shares ${pos ? Number(BigInt(pos.shares.toString())) / 1e6 : 0}, queued ${pos ? pos.pendingDeposit.toNumber() / 1e6 : 0}`);
  }
  const md = [
    `# Synthetic weekend: verification (${new Date().toISOString()})`,
    "",
    `Relay: ${l.base}. Results computed independently from ESPN final scores, compared with on-chain resolution; winning singles collected through the relay; accas checked on-chain.`,
    "",
    `**${pass} passed, ${fail} failed, ${pending} pending** (of ${pass + fail + pending} placed bets)`,
    "",
    "| Wallet | Bet | Selection | Stake | Odds | Result | Check |",
    "|---|---|---|---|---|---|---|",
    ...rows,
    "",
    "LP:",
    ...lpRows,
    "",
  ].join("\n");
  const out = path.join(path.dirname(LEDGER), "verify.md");
  fs.writeFileSync(out, md);
  console.log(md);
}

const main = { place, inplay, verify, cashout: cashoutPlace }[CMD as "place" | "inplay" | "verify" | "cashout"];
if (!main) throw new Error(`unknown command ${CMD}`);
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
