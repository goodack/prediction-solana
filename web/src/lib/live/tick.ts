/**
 * One live-loop tick: read ESPN + chain → plan → execute (suspensions first) → crank accas,
 * LP settlements and the daily epoch. Safe to run concurrently/repeatedly (idempotent on-chain).
 */
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import * as A from "../chain/accana";
import * as H from "../chain/house";
import { fetchMarketsByAuthority, type MarketState } from "../chain/pmamm";
import * as P from "../chain/pda";
import { send } from "../chain/tx";
import { fairPrices, type FairPrices } from "../feeds/fair";
import { parseReplayId } from "../feeds/replay";
import type { Fixture } from "../feeds/types";
import { allFixtures } from "./fixtures";
import { leagueByCode } from "../leagues";
import { CFG, plan, type Action } from "./plan";
import { planAutoReplay } from "./autoreplay";
import { isVoid, openingChance, payoutWithoutLeg } from "./void";

export interface TickCtx {
  conn: Connection;
  operator: Keypair;
  sponsor: Keypair; // pays epoch/settlement fees
  log?: (msg: string) => void;
  dryRun?: boolean;
  forceCrank?: boolean;
  /** Stop sending before this (ms epoch): the next minute's cron must never overlap this one. */
  deadline?: number;
}
const pastDeadline = (ctx: TickCtx, marginMs = 0) => !!ctx.deadline && Date.now() + marginMs > ctx.deadline;

const fairCache = new Map<string, { at: number; fair: FairPrices }>();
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

export async function tick(ctx: TickCtx): Promise<{ actions: Action[]; errors: string[] }> {
  const log = ctx.log ?? (() => {});
  const now = Math.floor(Date.now() / 1000);
  const authority = P.authorityPda();
  const [markets, closed, costBasis] = await Promise.all([
    fetchMarketsByAuthority(ctx.conn, authority),
    A.fetchClosedMarkets(ctx.conn),
    A.fetchCostBasis(ctx.conn),
  ]);
  const fixtures = await allFixtures(markets, now);
  const fair = new Map<string, FairPrices>();
  for (const f of fixtures) {
    const ko = new Date(f.kickoff).getTime() / 1000;
    // price only what the loop may act on: flagship leagues, replays, and fixtures with markets
    const lg = leagueByCode(f.league);
    const active = !!f.replay || !!lg?.auto || markets.some((m) => m.parsed?.eventId === f.id) || (!!lg?.autoHours && ko - now < (lg.autoHours + 1) * 3600);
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
  const actions = plan({ now, fixtures, markets, closed, fair, fairNow, costBasis, speed });
  const errors: string[] = [];
  if (ctx.dryRun) return { actions, errors };

  const h: H.HouseCtx = { conn: ctx.conn, operator: ctx.operator };
  const byAddr = new Map(markets.map((m) => [m.address, m]));
  const opened = new Set<string>();
  const skipped = new Set<string>();
  for (const a of actions) {
    if (pastDeadline(ctx)) {
      log(`DEFER ${actions.length - actions.indexOf(a)} actions to the next run (deadline)`);
      break;
    }
    try {
      if (a.type === "suspend") {
        const sig = await H.suspend(h, new PublicKey(a.market));
        log(`SUSPEND ${a.fixtureId} ${byAddr.get(a.market)?.parsed?.kind} (${a.reason}) ${sig ?? "noop"}`);
        await H.redeemInventory(h, new PublicKey(a.market)).catch(() => null);
      } else if (a.type === "create") {
        // automatic markets outside the flagship leagues spend from a budget: keep free pool
        // capital and the authority's SOL (market rent) for flagship games, replays and accas
        // (checked per new fixture, at most 2 per pass, 16 per day; SOL kept back for flagship
        // markets and goal windows, which never wait on this budget)
        const lgA = leagueByCode(fixtures.find((f) => f.id === a.fixtureId)?.league ?? "");
        if (!a.kind.startsWith("GW:") && !lgA?.auto && lgA?.autoHours && !markets.some((m) => m.parsed?.eventId === a.fixtureId)) {
          if (!opened.has(a.fixtureId)) {
            const b = opened.size >= 2 ? { ok: false, why: "2 new fixtures per pass" } : await autoBudget(ctx, markets, now);
            if (!b.ok) {
              if (!skipped.has(a.fixtureId)) log(`SKIP auto-open ${a.fixtureId}: ${b.why}`);
              skipped.add(a.fixtureId);
              continue;
            }
            opened.add(a.fixtureId);
          }
        }
        if (a.kind.startsWith("GW:")) {
          // re-read the chain: another loop may have opened a window seconds ago
          const fresh = await fetchMarketsByAuthority(ctx.conn, authority);
          const busy = fresh.some((m) => m.parsed?.eventId === a.fixtureId && m.parsed.kind.startsWith("GW:") && !m.resolved && !m.suspended);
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

  // accas, LP settlements, epoch: every ~15 s is plenty
  if (now % 15 >= 3 && !ctx.forceCrank) return { actions, errors };
  if (pastDeadline(ctx, 8_000)) return { actions, errors }; // cranks can wait 15 s, never overlap
  await crankAccas(ctx, markets, fixtures, now).catch((e) => errors.push(`accas: ${(e as Error).message}`));
  await crankPool(ctx, now, fixtures, markets).catch((e) => errors.push(`pool: ${(e as Error).message}`));
  await autoReplay(ctx, fixtures, markets, now).catch((e) => errors.push(`replay: ${(e as Error).message}`));
  return { actions, errors };
}

/** Can the loop open more non-flagship markets right now? (free capital + rent SOL floors) */
const AUTO_SOL_FLOOR = Number(process.env.AUTO_SOL_FLOOR ?? 2);
const AUTO_DAILY_CAP = Number(process.env.AUTO_DAILY_CAP ?? 16);

async function autoBudget(ctx: TickCtx, markets: MarketState[], now: number): Promise<{ ok: boolean; why: string }> {
  const dayStart = now - (now % 86_400);
  const today = new Set(markets.filter((m) => m.startTs >= dayStart && m.parsed?.eventId.includes(":")).map((m) => m.parsed!.eventId));
  if (today.size >= AUTO_DAILY_CAP) return { ok: false, why: `${AUTO_DAILY_CAP} automatic fixtures today` };
  const pool = await A.fetchPool(ctx.conn);
  const vault = await H.vaultBalance(ctx.conn);
  const owed = BigInt(pool.liability.toString()) + BigInt(pool.pendingDeposits.toString()) + BigInt(pool.claimable.toString()) + BigInt(pool.protocolFees.toString());
  const free = vault - owed;
  if (free < 2_500_000_000n) return { ok: false, why: `free capital ${Number(free) / 1e6} below 2,500` };
  const sol = (await ctx.conn.getBalance(P.authorityPda())) / 1e9;
  if (sol < AUTO_SOL_FLOOR) return { ok: false, why: `authority SOL ${sol.toFixed(2)} below ${AUTO_SOL_FLOOR} (kept for flagship markets + goal windows)` };
  return { ok: true, why: "" };
}

async function crankAccas(ctx: TickCtx, markets: MarketState[], fixtures: Fixture[], now: number) {
  const byAddr = new Map(markets.map((m) => [m.address, m]));
  const fixtureOf = new Map(fixtures.map((f) => [f.id, f]));
  const accas = await A.fetchAllAccas(ctx.conn);
  for (const { publicKey, account: a } of accas) {
    if (a.status !== 0) continue;
    const legs = a.legs.slice(0, a.legCount);
    // Postponed and not played within 48 h: void the leg (bookmaker rule), one per pass.
    let payout = BigInt(a.payout.toString());
    for (const [i, l] of legs.entries()) {
      const m = byAddr.get(l.market.toBase58());
      if (l.side === 0 || !m || !isVoid(m, fixtureOf.get(m.parsed?.eventId ?? ""), now)) continue;
      const np = BigInt(payoutWithoutLeg(Number(payout), a.stake.toNumber(), openingChance(m, l.side)));
      const sig = await send(ctx.conn, [await A.ixVoidAccaLeg(ctx.conn, { operator: ctx.operator.publicKey, acca: publicKey, market: l.market, legIndex: i, newPayout: np })], [ctx.operator]);
      ctx.log?.(`VOID leg ${i} of acca ${publicKey.toBase58()} (${m.parsed?.eventId} postponed): returns ${Number(payout) / 1e6} → ${Number(np) / 1e6} ${sig}`);
      l.side = 0;
      payout = np;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const states = legs.map((l: any) => ({ l, m: byAddr.get(l.market.toBase58()) }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lost = states.some((s: any) => s.l.side !== 0 && s.m?.resolved && s.m.winningSide !== s.l.side);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const won = states.every((s: any) => s.l.side === 0 || (s.m?.resolved && s.m.winningSide === s.l.side));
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
  const fx = new Map(fixtures.map((f) => [f.id, f]));
  // void (postponed, unplayed) markets carry no result: valued at cost, they don't block the epoch
  const unsettled = markets.some((m) => !m.resolved && m.endTs <= now && !isVoid(m, fx.get(m.parsed?.eventId ?? ""), now));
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
  const opSol = (await ctx.conn.getBalance(ctx.operator.publicKey)) / 1e9;
  if (opSol < 0.5) ctx.log?.(`ALERT operator SOL low: ${opSol.toFixed(3)}: suspensions + settlement stop at 0; top up ${ctx.operator.publicKey.toBase58()}`);
  const authSol = (await ctx.conn.getBalance(P.authorityPda())) / 1e9;
  if (authSol < 1) ctx.log?.(`ALERT authority SOL low: ${authSol.toFixed(3)}: market rent (goal windows!) needs it; top up ${P.authorityPda().toBase58()}`);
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

/** Run ticks back-to-back for ~`budgetMs` (one Vercel cron invocation). */
export async function runLoop(ctx: TickCtx, budgetMs = 50_000, everyMs = 3_000) {
  const t0 = Date.now();
  // the cron fires every 60 s: no transaction may start after 56 s, so two runs never overlap
  ctx = { ...ctx, deadline: Math.min(ctx.deadline ?? Infinity, t0 + 56_000) };
  let ticks = 0;
  const errors: string[] = [];
  while (Date.now() - t0 < budgetMs) {
    const s = Date.now();
    try {
      const r = await tick(ctx);
      errors.push(...r.errors);
    } catch (e) {
      errors.push((e as Error).message);
    }
    ticks++;
    const wait = everyMs - (Date.now() - s);
    if (wait > 0 && Date.now() - t0 + wait < budgetMs) await new Promise((r) => setTimeout(r, wait));
    else if (wait > 0) break;
  }
  return { ticks, errors: errors.slice(-20) };
}
