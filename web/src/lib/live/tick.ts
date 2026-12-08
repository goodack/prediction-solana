/**
 * One live-loop tick: read ESPN + chain → plan → execute (suspensions first) → crank accas,
 * LP settlements and the daily epoch. Safe to run concurrently/repeatedly (idempotent on-chain).
 */
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import * as A from "../chain/accana";
import * as H from "../chain/house";
import { MarketBook, type MarketState } from "../chain/pmamm";
import * as P from "../chain/pda";
import { send } from "../chain/tx";
import { fairPrices, polymarketLiveHome, type FairPrices } from "../feeds/fair";
import { parseReplayId } from "../feeds/replay";
import type { Fixture } from "../feeds/types";
import { allFixtures } from "./fixtures";
import { leagueByCode } from "../leagues";
import { CFG, plan, type Action } from "./plan";
import { planAutoReplay } from "./autoreplay";
import { isLiveKind, liveEligible, modelHomeWin, type LiveFair } from "./inplay";

/** Live home win probability: Polymarket's in-play book, else ESPN's model, else ours. */
async function liveFairFor(f: Fixture, preHome: number): Promise<LiveFair> {
  if (!f.replay) {
    const pm = await polymarketLiveHome(f).catch(() => null);
    if (pm != null) return { home: pm, source: "polymarket" };
  }
  if (f.winProb != null) return { home: f.winProb, source: "espn" };
  return { home: modelHomeWin(f, preHome), source: "model" };
}

export interface TickCtx {
  conn: Connection;
  operator: Keypair;
  sponsor: Keypair; // pays epoch/settlement fees
  log?: (msg: string) => void;
  dryRun?: boolean;
  forceCrank?: boolean;
}

const fairCache = new Map<string, { at: number; fair: FairPrices }>();
let book: MarketBook | null = null;
/** Accas, LP settlements, epoch and auto-replay: every ~15 s is plenty. */
const CRANK_EVERY_MS = 12_000;
let lastCrank = 0;

/**
 * Wound-down markets and cost basis change only when the loop itself acts (or a bet settles), so
 * re-read them every 30 s rather than every tick: each is a getProgramAccounts call, the
 * scarcest thing on the RPC plan. Cleared whenever a tick executes actions.
 */
const SLOW_READ_MS = 30_000;
let slowReads: { at: number; closed: Set<string>; costBasis: Map<string, bigint> } | null = null;

async function closedAndCostBasis(conn: Connection) {
  if (slowReads && Date.now() - slowReads.at < SLOW_READ_MS) return slowReads;
  const [closed, costBasis] = await Promise.all([A.fetchClosedMarkets(conn), A.fetchCostBasis(conn)]);
  slowReads = { at: Date.now(), closed, costBasis };
  return slowReads;
}

const IN_PLAY = new Set(["1H", "HT", "2H", "live"]);
/** How far ahead a kick-off or window close makes the loop tick fast. */
const HOT_AHEAD_SECS = 120;

/**
 * Does the loop need to tick every few seconds? Only while something can move: a game we price
 * is in play (real or replay), a kick-off or window close is imminent, or this tick acted.
 * Otherwise (pre-match repricing, opening tomorrow's markets, settling) a slow tick is enough,
 * and every tick costs several getProgramAccounts calls against the RPC quota.
 */
export function isHot(now: number, fixtures: Fixture[], markets: MarketState[], liveIds: Set<string>, acted: boolean): boolean {
  if (acted) return true;
  const open = markets.filter((m) => !m.resolved);
  const ours = new Set(open.map((m) => m.parsed?.eventId));
  for (const f of fixtures) {
    if (IN_PLAY.has(f.phase) && (ours.has(f.id) || liveIds.has(f.id))) return true;
    const ko = new Date(f.kickoff).getTime() / 1000;
    if (f.phase === "pre" && ours.has(f.id) && Math.abs(ko - now) < HOT_AHEAD_SECS) return true;
  }
  return open.some((m) => !m.suspended && m.endTs > now && m.endTs - now < HOT_AHEAD_SECS);
}
const liveFairCache = new Map<string, { at: number; fair: FairPrices }>();

async function fairFor(f: Fixture, markets: MarketState[]): Promise<FairPrices> {
  // If the pre-match markets exist, their seed prices are the fair prices we opened at.
  const ms = markets.filter((m) => m.parsed?.eventId === f.id);
  const seed = (k: string) => ms.find((m) => m.parsed!.kind === k)?.initialPriceBps;
  const [h, d, a, o] = [seed("1X2:H"), seed("1X2:D"), seed("1X2:A"), seed("OU25")];
  if (h && d && a && o) return { home: h / 1e4, draw: d / 1e4, away: a / 1e4, over25: o / 1e4, source: "polymarket" };
  const [mh, ma, tot] = [seed("ML:H"), seed("ML:A"), ms.find((m) => m.parsed!.kind === "TOT")];
  if (mh && ma && tot) return { home: mh / 1e4, draw: 0, away: ma / 1e4, over25: tot.initialPriceBps / 1e4, totalLine: Number(tot.parsed!.label), source: "polymarket" };
  const hit = fairCache.get(f.id);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.fair;
  // replays price off the source match (its Polymarket event is closed, so use the model)
  const fair = parseReplayId(f.id) ? await fairPrices({ ...f, kickoff: f.replay!.sourceKickoff }) : await fairPrices(f);
  fairCache.set(f.id, { at: Date.now(), fair });
  return fair;
}

export async function tick(ctx: TickCtx): Promise<{ actions: Action[]; errors: string[]; hot: boolean }> {
  const log = ctx.log ?? (() => {});
  const now = Math.floor(Date.now() / 1000);
  const authority = P.authorityPda();
  book ??= new MarketBook(authority);
  const [markets, { closed, costBasis }] = await Promise.all([book.read(ctx.conn), closedAndCostBasis(ctx.conn)]);
  const fixtures = await allFixtures(markets, now);
  const fair = new Map<string, FairPrices>();
  for (const f of fixtures) {
    const ko = new Date(f.kickoff).getTime() / 1000;
    // price only what the loop may act on: flagship leagues, replays, and fixtures with markets
    const lg = leagueByCode(f.league);
    const active = !!f.replay || !!lg?.auto || (!!lg?.liveAuto && f.phase === "live") || markets.some((m) => m.parsed?.eventId === f.id);
    const relevant = active && (f.phase === "1H" || f.phase === "2H" || f.phase === "live" || (f.phase === "pre" && ko - now < (CFG.prematchHours + 1) * 3600));
    if (relevant) fair.set(f.id, await fairFor(f, markets));
  }
  const fairNow = new Map<string, FairPrices>();
  for (const f of fixtures) {
    if (f.phase !== "pre" || f.replay || !markets.some((m) => m.parsed?.eventId === f.id && !m.resolved)) continue;
    const hit = liveFairCache.get(f.id);
    if (hit && Date.now() - hit.at < 5 * 60_000) fairNow.set(f.id, hit.fair);
    else {
      const fr = await fairPrices(f);
      liveFairCache.set(f.id, { at: Date.now(), fair: fr });
      fairNow.set(f.id, fr);
    }
  }
  const speed = (f: Fixture) => f.replay?.speed ?? 1;
  const liveFair = new Map<string, LiveFair>();
  const hasMarkets = new Set(markets.map((m) => m.parsed?.eventId));
  const liveIds = liveEligible(fixtures, (id) => hasMarkets.has(id), (code) => !!leagueByCode(code)?.liveAuto);
  await Promise.all(
    fixtures
      .filter((f) => liveIds.has(f.id))
      .map(async (f) => {
        // a replay's first in-play market opened at the pre-game price
        const first = markets.filter((m) => m.parsed?.eventId === f.id && isLiveKind(m.parsed.kind)).sort((a, b) => a.parsed!.kind.localeCompare(b.parsed!.kind))[0];
        const pre = f.replay && first ? first.initialPriceBps / 1e4 : fair.get(f.id)?.home ?? 0.5;
        liveFair.set(f.id, await liveFairFor(f, pre));
      }),
  );
  const actions = plan({ now, fixtures, markets, closed, fair, fairNow, costBasis, speed, liveFair });
  const errors: string[] = [];
  const hot = isHot(now, fixtures, markets, liveIds, actions.length > 0);
  if (ctx.dryRun) return { actions, errors, hot };

  const h: H.HouseCtx = { conn: ctx.conn, operator: ctx.operator };
  const byAddr = new Map(markets.map((m) => [m.address, m]));
  if (actions.length) slowReads = null; // what we're about to do changes them
  for (const a of actions) {
    try {
      if (a.type === "suspend") {
        const sig = await H.suspend(h, new PublicKey(a.market));
        log(`SUSPEND ${a.fixtureId} ${byAddr.get(a.market)?.parsed?.kind} (${a.reason}) ${sig ?? "noop"}`);
        await H.redeemInventory(h, new PublicKey(a.market)).catch(() => null);
      } else if (a.type === "create") {
        if (a.kind.startsWith("GW:") || isLiveKind(a.kind)) {
          // re-read the chain: another loop may have opened a window seconds ago
          const fresh = await book.read(ctx.conn, true);
          const fam = a.kind.slice(0, 3);
          const busy = fresh.some((m) => m.parsed?.eventId === a.fixtureId && m.parsed.kind.startsWith(fam) && !m.resolved && !m.suspended && m.endTs > now);
          if (busy) {
            log(`SKIP window ${a.fixtureId}: one is already open`);
            continue;
          }
        }
        const r = await H.createMarket(h, { eventId: a.fixtureId, kind: a.kind, label: a.label, endTs: a.endTs, priceBps: a.priceBps, seed: a.seed });
        log(`OPEN ${a.fixtureId} ${a.kind} "${a.label}" @${a.priceBps / 100}% ${r.market.toBase58()} ${r.sig ?? "exists"}`);
      } else if (a.type === "resolve") {
        const sigs = await H.resolveAndWindDown(h, new PublicKey(a.market), a.side);
        log(`RESOLVE ${a.fixtureId} ${byAddr.get(a.market)?.parsed?.kind} → ${a.side.toUpperCase()} (${a.why}) ${sigs.length} txs`);
      } else if (a.type === "topup") {
        const sig = await H.topUp(h, new PublicKey(a.market), a.amount);
        log(`TOPUP ${a.fixtureId} ${byAddr.get(a.market)?.parsed?.kind} +${Number(a.amount) / 1e6} ${sig}`);
      } else if (a.type === "reprice") {
        const sig = await H.repriceTo(h, new PublicKey(a.market), a.target);
        log(`REPRICE ${a.fixtureId} ${byAddr.get(a.market)?.parsed?.kind} ${(a.from * 100).toFixed(1)}% → ${(a.target * 100).toFixed(1)}% ${sig ?? "noop"}`);
      } else if (a.type === "winddown") {
        const m = byAddr.get(a.market)!;
        const sigs = await H.resolveAndWindDown(h, new PublicKey(a.market), m.winningSide === 1 ? "yes" : "no");
        log(`WINDDOWN ${a.fixtureId} ${m.parsed?.kind} ${sigs.length} txs`);
      }
    } catch (e: unknown) {
      const msg = `${a.type} ${"market" in a ? a.market : a.fixtureId}: ${(e as Error).message?.slice(0, 200)}`;
      errors.push(msg);
      log(`ERR ${msg}`);
    }
  }

  if (Date.now() - lastCrank < CRANK_EVERY_MS && !ctx.forceCrank) return { actions, errors, hot };
  lastCrank = Date.now();
  await fundAuthority(ctx).catch((e) => errors.push(`rent: ${(e as Error).message}`));
  await crankAccas(ctx, markets).catch((e) => errors.push(`accas: ${(e as Error).message}`));
  await crankPool(ctx, now, fixtures, markets).catch((e) => errors.push(`pool: ${(e as Error).message}`));
  await autoReplay(ctx, fixtures, markets, now).catch((e) => errors.push(`replay: ${(e as Error).message}`));
  return { actions, errors, hot };
}

/**
 * The authority PDA pays every new market's rent (~0.018 SOL, not recoverable). When it ran dry
 * on 8 Dec, market creation failed with System Program error 0x1 (no replays, no in-play windows).
 * Below 0.5 SOL, move 1 SOL across from the operator while it can spare it; log either way.
 */
const AUTHORITY_MIN_SOL = 0.5;
const AUTHORITY_TOPUP_SOL = 1;
const OPERATOR_KEEP_SOL = 0.3;

async function fundAuthority(ctx: TickCtx) {
  const auth = P.authorityPda();
  const sol = (await ctx.conn.getBalance(auth)) / LAMPORTS_PER_SOL;
  if (sol >= AUTHORITY_MIN_SOL) return;
  const op = (await ctx.conn.getBalance(ctx.operator.publicKey)) / LAMPORTS_PER_SOL;
  if (op < AUTHORITY_TOPUP_SOL + OPERATOR_KEEP_SOL) {
    ctx.log?.(`LOW SOL: authority PDA ${sol.toFixed(3)} SOL, operator ${op.toFixed(3)} SOL: fund ${auth.toBase58()} (market rent) from the deployer`);
    return;
  }
  const ix = SystemProgram.transfer({ fromPubkey: ctx.operator.publicKey, toPubkey: auth, lamports: AUTHORITY_TOPUP_SOL * LAMPORTS_PER_SOL });
  const sig = await send(ctx.conn, [ix], [ctx.operator]);
  ctx.log?.(`LOW SOL: authority PDA ${sol.toFixed(3)} SOL, moved ${AUTHORITY_TOPUP_SOL} SOL from the operator (${(op - AUTHORITY_TOPUP_SOL).toFixed(3)} left) ${sig}`);
}

async function crankAccas(ctx: TickCtx, markets: MarketState[]) {
  const byAddr = new Map(markets.map((m) => [m.address, m]));
  const accas = await A.fetchAllAccas(ctx.conn);
  for (const { publicKey, account: a } of accas) {
    if (a.status !== 0) continue;
    const legs = a.legs.slice(0, a.legCount);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const states = legs.map((l: any) => ({ l, m: byAddr.get(l.market.toBase58()) }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lost = states.some((s: any) => s.m?.resolved && s.m.winningSide !== s.l.side);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const won = states.every((s: any) => s.m?.resolved && s.m.winningSide === s.l.side);
    if (!lost && !won) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ix = await A.ixSettleAcca(ctx.conn, publicKey, a.owner, legs.map((l: any) => l.market));
    const sig = await send(ctx.conn, [ix], [ctx.sponsor]);
    ctx.log?.(`SETTLE acca ${publicKey.toBase58()} ${won ? "WON" : "LOST"} ${sig}`);
  }
}

async function crankPool(ctx: TickCtx, now: number, fixtures: Fixture[], markets: MarketState[]) {
  const pool = await A.fetchPool(ctx.conn);
  if (!pool) return;
  const due = now >= pool.lastEpochTs.toNumber() + pool.epochIntervalSecs.toNumber();
  const hourUtc = new Date(now * 1000).getUTCHours();
  // Daily window 06:00–08:00 CET. Nothing may be in play or awaiting its result: every market
  // past its end_ts (kick-off for pre-match, window end for in-play) must have settled. Markets
  // that haven't kicked off are valued at cost on-chain, so they don't block the epoch.
  // only fixtures we have markets on matter (other leagues' games don't touch the pool)
  const ours = new Set(markets.filter((m) => !m.resolved).map((m) => m.parsed?.eventId));
  const inPlay = fixtures.some((f) => ours.has(f.id) && (f.phase === "1H" || f.phase === "HT" || f.phase === "2H" || f.phase === "live"));
  const unsettled = markets.some((m) => !m.resolved && m.endTs <= now);
  let stale = false;
  if (due && hourUtc >= 5 && hourUtc < 7 && !inPlay && !unsettled) {
    // The epoch values open markets at cost and open accas at their stake, which is only fair
    // while nothing about them is known yet. Wait while a settled market hasn't been wound down,
    // or an open acca already has a decided leg (LPs could enter/exit ahead of a known result).
    const closed = await A.fetchClosedMarkets(ctx.conn);
    const resolved = new Set(markets.filter((m) => m.resolved).map((m) => m.address));
    const notWound = [...resolved].some((a) => !closed.has(a));
    const accas = await A.fetchAllAccas(ctx.conn);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const decided = accas.some(({ account: a }: any) => a.status === 0 && a.legs.slice(0, a.legCount).some((l: any) => resolved.has(l.market.toBase58())));
    stale = notWound || decided;
    if (stale) ctx.log?.(`EPOCH waiting: ${notWound ? "a settled market isn't wound down yet" : "an open acca has a decided leg"}`);
  }
  if (due && hourUtc >= 5 && hourUtc < 7 && !inPlay && !unsettled && !stale) {
    const e = BigInt(pool.epoch.toString());
    const sig = await send(ctx.conn, [await A.ixProcessEpoch(ctx.conn, ctx.operator.publicKey, e)], [ctx.operator]);
    ctx.log?.(`EPOCH #${e} processed ${sig}`);
  }
  // The sponsor pays every relayed fee and bettor rent: shout when it runs low.
  const sponsorSol = (await ctx.conn.getBalance(ctx.sponsor.publicKey)) / 1e9;
  if (sponsorSol < 0.5) ctx.log?.(`ALERT sponsor SOL low: ${sponsorSol.toFixed(3)} (top up ${ctx.sponsor.publicKey.toBase58()})`);
  const fresh = await A.fetchPool(ctx.conn);
  const lps = await A.fetchAllLps(ctx.conn);
  for (const { account: lp } of lps) {
    const pending = !lp.pendingDeposit.isZero() || !lp.pendingWithdrawShares.isZero();
    if (pending && lp.pendingEpoch.lt(fresh.epoch)) {
      const sig = await send(ctx.conn, [await A.ixLpSettle(ctx.conn, lp.owner, BigInt(lp.pendingEpoch.toString()))], [ctx.sponsor]);
      ctx.log?.(`LP settle ${lp.owner.toBase58()} ${sig}`);
    }
  }
}

async function autoReplay(ctx: TickCtx, fixtures: Fixture[], markets: MarketState[], now: number) {
  if (process.env.AUTO_REPLAY === "off") return;
  const p = planAutoReplay(now, fixtures, markets);
  if (!p) return;
  // keep capital for real fixtures and acca collateral: a replay pair needs ~1,000 mUSDC of seeds
  const pool = await A.fetchPool(ctx.conn);
  const vault = await H.vaultBalance(ctx.conn);
  const owed = BigInt(pool.liability.toString()) + BigInt(pool.pendingDeposits.toString()) + BigInt(pool.claimable.toString()) + BigInt(pool.protocolFees.toString());
  if (vault - owed < 1_500_000_000n) {
    ctx.log?.(`REPLAY skipped: free pool capital ${(Number(vault - owed) / 1e6).toFixed(0)} mUSDC`);
    return;
  }
  const h: H.HouseCtx = { conn: ctx.conn, operator: ctx.operator };
  for (let i = 0; i < p.sources.length; i++) {
    const src = p.sources[i];
    const fair = await fairPrices({ ...src });
    for (const [kind, label, pr] of [["1X2:H", src.home.short, fair.home], ["1X2:D", "Draw", fair.draw], ["1X2:A", src.away.short, fair.away], ["OU25", "Over 2.5", fair.over25]] as const) {
      await H.createMarket(h, { eventId: p.ids[i], kind, label, endTs: p.slotUnix, priceBps: Math.round(pr * 10_000), seed: CFG.prematchSeed });
    }
    ctx.log?.(`REPLAY scheduled ${p.ids[i]} (${src.home.short} v ${src.away.short})`);
  }
}

/**
 * Run ticks for ~`budgetMs` (one Vercel cron invocation): every `everyMs` while something is live,
 * every `idleMs` otherwise. A tick that fails counts as hot so the next attempt comes quickly.
 */
export async function runLoop(ctx: TickCtx, budgetMs = 55_000, everyMs = 3_000, idleMs = 15_000) {
  const t0 = Date.now();
  let ticks = 0;
  let hotTicks = 0;
  const errors: string[] = [];
  while (Date.now() - t0 < budgetMs) {
    const s = Date.now();
    let hot = true;
    try {
      const r = await tick(ctx);
      errors.push(...r.errors);
      hot = r.hot;
    } catch (e) {
      errors.push((e as Error).message);
    }
    ticks++;
    if (hot) hotTicks++;
    const wait = (hot ? everyMs : idleMs) - (Date.now() - s);
    if (wait > 0 && Date.now() - t0 + wait < budgetMs) await new Promise((r) => setTimeout(r, wait));
    else if (wait > 0) break;
  }
  return { ticks, hotTicks, errors: errors.slice(-20) };
}
