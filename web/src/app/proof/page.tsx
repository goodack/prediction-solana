import type { Metadata } from "next";
import Link from "next/link";
import { ACCANA_PROGRAM_ID } from "@/lib/chain/config";
import { proofView, type GapStats, type SuspensionRow } from "@/lib/server/proof";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata: Metadata = {
  title: "Accana: suspension log",
  description: "Every in-play suspension on Accana, matched to the play that caused it and the Solana transaction that suspended the market.",
};

const tx = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;
const acct = (a: string) => `https://solscan.io/account/${a}?cluster=devnet`;
const time = (ts: number) => new Date(ts * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Andorra" });
const day = (ts: number) => new Date(ts * 1000).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Andorra" });
const secs = (n: number | null) => (n == null ? "–" : `${n} s`);
const LEAGUE: Record<string, string> = { nfl: "NFL", nba: "NBA", nhl: "NHL", cfb: "NCAAF", cbb: "NCAAB", epl: "Premier League", ucl: "Champions League", lal: "LaLiga", uel: "Europa League", sea: "Serie A", bun: "Bundesliga", fl1: "Ligue 1", mls: "MLS" };
const KIND: Record<SuspensionRow["kind"], string> = { score: "Score", "period-end": "End of period", "full-time": "Full time" };

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-l bg-stand p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 font-display text-dl num">{value}</div>
      <div className="mt-1 text-xs text-muted">{note}</div>
    </div>
  );
}

function Stats({ title, s, note }: { title: string; s: GapStats; note: string }) {
  return (
    <p className="text-sm text-muted">
      <span className="font-semibold text-chalk">{title}:</span> {s.count} suspensions, median {secs(s.median)}, 90th percentile {secs(s.p90)}, slowest {secs(s.max)}. {note}
    </p>
  );
}

export default async function ProofPage() {
  let p;
  try {
    p = await proofView();
  } catch {
    return <main className="mx-auto max-w-3xl p-6 text-muted">The suspension log couldn&apos;t load just now. Try again in a minute.</main>;
  }
  const picks = p.live.betsInGap + p.replay.betsInGap;
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <header className="space-y-3">
        <Link href="/play" className="text-sm text-muted hover:text-chalk">‹ Back to Accana</Link>
        <h1 className="font-display text-dxl leading-none">Suspension log</h1>
        <p className="max-w-3xl text-muted">
          Every in-play market on Accana is suspended on-chain when something happens: a goal, a score, the end of a quarter. Each row below matches a suspension to the play
          that caused it. The play time is ESPN&apos;s recorded wall clock for that play; the suspension time is the Solana block time of the house&apos;s{" "}
          <code className="text-chalk">WithdrawLiquidity</code> transaction, linked so you can check it. &quot;Picks in the gap&quot; counts picks that landed after the play but before the suspension.
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Summary">
        <Tile label="Live games: play to on-chain suspension" value={secs(p.live.median)} note={`median of ${p.live.count}; includes the free ESPN feed's own delay`} />
        <Tile label="Our part: feed to on-chain suspension" value={secs(p.replay.median)} note={`median of ${p.replay.count} replay suspensions, where the feed has no delay`} />
        <Tile label="Picks that beat a suspension" value={String(picks)} note={`of ${p.betsChecked} in-play picks checked across ${p.marketsChecked} markets`} />
      </section>

      <section className="space-y-1.5 rounded-l bg-stand p-4">
        <Stats title="Live" s={p.live} note="Almost all of this is the public feed: production would read an official low-latency feed." />
        <Stats title="Replays" s={p.replay} note="Our loop polls every 3 s and Solana confirms in about a second." />
        <p className="text-sm text-muted">
          On top of suspension, every in-play pick waits 5 seconds and is refused if the score or the price moved in the meantime. {p.otherClosures} more markets closed without a triggering play
          (a goal window that ran out, or a result that became near-certain). Last 4 days. Updated {time(p.generatedAt)} CET.{" "}
          {p.pending > 0 && <>{p.pending} newer markets are still being read from the chain: refresh in a minute.{" "}</>}
          <a className="underline decoration-line underline-offset-2 hover:text-chalk" href="/api/proof">JSON</a> ·{" "}
          <a className="underline decoration-line underline-offset-2 hover:text-chalk" href={acct(ACCANA_PROGRAM_ID.toBase58())}>Program</a>
        </p>
      </section>

      {/* desktop table */}
      <section className="hidden overflow-x-auto rounded-l bg-stand md:block" aria-label="Suspensions">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="p-3 font-normal">Match</th>
              <th className="p-3 font-normal">What happened</th>
              <th className="p-3 font-normal">Score</th>
              <th className="p-3 font-normal">Play at</th>
              <th className="p-3 font-normal">Suspended at</th>
              <th className="p-3 text-right font-normal">Gap</th>
              <th className="p-3 text-right font-normal">Picks in gap</th>
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r) => (
              <tr key={r.market} className="border-t border-line align-top">
                <td className="p-3">
                  <div className="font-medium">{r.match}</div>
                  <div className="text-xs text-muted">
                    {LEAGUE[r.league] ?? r.league}
                    {r.replay ? " · replay" : ""} · {day(r.eventTs)}
                  </div>
                </td>
                <td className="max-w-xs p-3">
                  <div>{KIND[r.kind]}</div>
                  {r.kind === "score" && <div className="truncate text-xs text-muted" title={r.trigger}>{r.trigger}</div>}
                </td>
                <td className="p-3 num">
                  {r.scoreBefore} → {r.scoreAfter}
                </td>
                <td className="p-3 num">{time(r.eventTs)}</td>
                <td className="p-3 num">
                  <a className="underline decoration-line underline-offset-2 hover:text-chalk" href={tx(r.suspendSig)} target="_blank" rel="noreferrer">
                    {time(r.suspendTs)}
                  </a>
                </td>
                <td className="p-3 text-right num font-semibold">{r.gapSecs} s</td>
                <td className={`p-3 text-right num ${r.betsInGap ? "font-semibold text-card" : "text-muted"}`}>{r.betsInGap}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* phone cards */}
      <ul className="space-y-2 md:hidden" aria-label="Suspensions">
        {p.rows.map((r) => (
          <li key={r.market} className="rounded-m bg-stand p-3 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{r.match}</span>
              <span className="num font-semibold">{r.gapSecs} s</span>
            </div>
            <div className="text-xs text-muted">
              {LEAGUE[r.league] ?? r.league}
              {r.replay ? " · replay" : ""} · {KIND[r.kind]} · {r.scoreBefore} → {r.scoreAfter}
            </div>
            {r.kind === "score" && <div className="mt-1 truncate text-xs text-muted">{r.trigger}</div>}
            <div className="mt-1 text-xs num text-muted">
              Play {time(r.eventTs)} · suspended{" "}
              <a className="underline decoration-line underline-offset-2" href={tx(r.suspendSig)} target="_blank" rel="noreferrer">
                {time(r.suspendTs)}
              </a>{" "}
              · {r.betsInGap} picks in gap
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
