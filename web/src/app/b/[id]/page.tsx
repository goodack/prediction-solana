import type { Metadata } from "next";
import Link from "next/link";
import { shareView } from "@/lib/server/share";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const v = await shareView(id).catch(() => null);
  if (!v) return { title: "Accana" };
  const title = `${v.kind} at ${v.odds.toFixed(2)}${v.handle ? ` by @${v.handle}` : ""} | Accana`;
  const description = v.legs.map((l) => `${l.pick} (${l.match})`).join(" · ");
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

const RESULT: Record<string, string> = { won: "Won", lost: "Lost", pending: "", void: "Void" };

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await shareView(id).catch(() => null);
  if (!v) {
    return (
      <main className="mx-auto max-w-md p-6">
        <p className="text-muted">That bet wasn&apos;t found.</p>
        <Link href="/" className="mt-4 inline-block underline">Go to Accana</Link>
      </main>
    );
  }
  const status = v.status === "won" ? `Won ${v.returns.toFixed(2)}` : v.status === "lost" ? "Lost" : v.status === "cashed_out" ? "Cashed out" : `Returns ${v.returns.toFixed(2)}`;
  const blink = `https://dial.to/?action=${encodeURIComponent(`solana-action:https://accana.vercel.app/api/actions/acca/${id}`)}&cluster=devnet`;
  return (
    <main className="mx-auto max-w-md space-y-5 p-5 pt-8">
      <Link href="/" className="font-display text-title tracking-wide">ACCANA</Link>
      <section className="rounded-l bg-stand p-5 ring-1 ring-line">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="font-display text-dm leading-none">{v.kind}</h1>
          <span className="num font-display text-dm leading-none">{v.odds.toFixed(2)}</span>
        </div>
        <p className="num mt-1 text-sm text-muted">
          {v.handle ? `@${v.handle} · ` : ""}
          {v.stake.toFixed(2)} test mUSDC, odds locked · <span className={v.status === "won" ? "text-proof" : "text-chalk"}>{status}</span>
        </p>
        <ol className="mt-4 space-y-2">
          {v.legs.map((l) => (
            <li key={l.market} className="flex items-center gap-3 rounded-m bg-night/50 px-3 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {l.crest && <img src={l.crest} alt="" width={22} height={22} />}
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{l.pick}</div>
                <div className="truncate text-xs text-muted">{l.match}</div>
              </div>
              {RESULT[l.result] && <span className={`text-xs font-semibold ${l.result === "won" ? "text-proof" : "text-muted"}`}>{RESULT[l.result]}</span>}
            </li>
          ))}
        </ol>
      </section>
      {v.backable ? (
        <div className="space-y-2">
          <Link href={`/?back=${id}`} className="grid h-12 place-items-center rounded-m bg-flare font-semibold text-night">
            Back this {v.legs.length === 1 ? "bet" : "acca"} too
          </Link>
          <a href={blink} target="_blank" rel="noreferrer" className="grid h-12 place-items-center rounded-m font-medium ring-1 ring-line">
            Back it from your wallet (Blink)
          </a>
        </div>
      ) : (
        <Link href="/" className="grid h-12 place-items-center rounded-m bg-flare font-semibold text-night">
          See what&apos;s on at Accana
        </Link>
      )}
      <p className="text-center text-xs text-muted">Solana devnet · test money · the house is open.</p>
    </main>
  );
}
