"use client";
/**
 * Connect your assistant (read-only). One prompt to paste into ChatGPT / Claude / Gemini, or an
 * MCP connector URL. The preview shows the answer the assistant would get right now, from the
 * same /api/agent/picks the assistant will read.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AgentPicks } from "@/lib/agent/views";
import { useApp } from "./store";

type Method = "prompt" | "connector";

export function assistantPrompt(base: string, wallet: string): string {
  return `You're my Accana assistant. Accana is a sports prediction market on Solana (devnet test money, 18+).

First, read ${base}/agents.md and follow it.

My wallet: ${wallet}
My picks, live: ${base}/api/agent/picks?w=${wallet}

When I ask how my picks are doing, open that link fresh and lead with its summary: live scores, legs still to play, what each pick is worth now.
If you can set reminders, check in at the kick-off times it lists and at full time, and only tell me what changed.
You can look up matches and prices too, but you can't place picks for me. Send me the match link instead.
Never push me to back more or chase a loss.`;
}

/** Entry point: a quiet button that opens the dialog. */
export function ConnectAssistantButton({ className = "", children }: { className?: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen(true)} className={className} aria-haspopup="dialog">
        {children ?? "Connect your assistant"}
      </button>
      {open && (
        <AssistantDialog
          onClose={() => {
            setOpen(false);
            ref.current?.focus();
          }}
        />
      )}
    </>
  );
}

/** My picks: the invitation row under the heading. */
export function ConnectAssistantRow() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-m bg-stand p-4 ring-1 ring-line">
      <AssistantGlyph />
      <p className="min-w-0 flex-1 basis-[220px] text-sm">
        <span className="font-medium">Follow your picks from ChatGPT, Claude or any assistant.</span>{" "}
        <span className="text-muted">Ask it how your acca&apos;s doing and it answers from live data.</span>
      </p>
      <ConnectAssistantButton className="h-11 w-full shrink-0 rounded-m bg-chalk px-4 text-sm font-semibold text-night hover:bg-chalk/90 sm:w-auto lg:h-10" />
    </div>
  );
}

/** A speech mark built from the Accana A: the assistant speaks for your slip. */
function AssistantGlyph() {
  return (
    <svg aria-hidden viewBox="0 0 40 40" className="h-10 w-10 shrink-0">
      <rect x="1" y="1" width="38" height="31" rx="9" fill="none" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1.5" />
      <path d="M11 32 L11 39 L18 32" fill="none" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M20 8 L29 26 L24.5 26 L20 17 L15.5 26 L11 26 Z" fill="#F3EFE6" />
      <circle cx="20" cy="22.6" r="1.9" fill="#FF5A1F" />
    </svg>
  );
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // older browsers / blocked clipboard: select-and-copy fallback
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 2500);
  }, []);
  return { copied, copy };
}

function AssistantDialog({ onClose }: { onClose: () => void }) {
  const { burner } = useApp();
  const [method, setMethod] = useState<Method>("prompt");
  const [picks, setPicks] = useState<AgentPicks | null>(null);
  const [failed, setFailed] = useState(false);
  const { copied, copy } = useCopy();
  const panel = useRef<HTMLDivElement>(null);
  const base = typeof window === "undefined" ? "" : window.location.origin;
  const wallet = burner?.publicKey.toBase58() ?? "";
  const prompt = assistantPrompt(base, wallet);
  const connector = `${base}/api/mcp?w=${wallet}`;

  // the same read the assistant will make
  useEffect(() => {
    if (!wallet) return;
    let alive = true;
    fetch(`/api/agent/picks?w=${wallet}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => alive && setPicks(j))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [wallet]);

  // modal basics: Escape closes, focus moves in, background doesn't scroll
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const els = [...panel.current.querySelectorAll<HTMLElement>("button, a[href], textarea, [tabindex='0']")].filter((el) => !el.hasAttribute("disabled"));
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-night/80 backdrop-blur-[2px] lg:items-center lg:p-6" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="assistant-title"
        onClick={(e) => e.stopPropagation()}
        className="sheet-up max-h-[92dvh] w-full overflow-y-auto rounded-t-[22px] bg-stand ring-1 ring-line scrollbar-thin lg:max-w-[980px] lg:rounded-l"
      >
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* How to connect */}
          <div className="p-5 lg:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="assistant-title" className="font-display text-dm">
                  Connect your assistant
                </h2>
                <p className="mt-2 max-w-[52ch] text-muted">Your assistant can follow your picks, live scores and prices. It can&apos;t place picks or move money.</p>
              </div>
              <button onClick={onClose} className="h-9 shrink-0 rounded-full px-3 text-sm text-muted ring-1 ring-line hover:text-chalk">
                Close
              </button>
            </div>

            <div role="tablist" aria-label="How to connect" className="mt-5 inline-flex rounded-full bg-night p-0.5 ring-1 ring-line">
              {(
                [
                  ["prompt", "Paste a prompt"],
                  ["connector", "Add a connector"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={method === k}
                  aria-controls={`assistant-${k}`}
                  onClick={() => setMethod(k)}
                  className={`h-10 rounded-full px-4 text-sm font-semibold transition-colors duration-150 ${method === k ? "bg-chalk text-night" : "text-muted hover:text-chalk"}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {method === "prompt" ? (
              <div id="assistant-prompt" role="tabpanel" className="mt-4">
                <p className="text-sm text-muted">Works in ChatGPT, Claude, Gemini or any assistant that can open a link.</p>
                <div className="relative mt-3">
                  <pre
                    tabIndex={0}
                    aria-label="Prompt to paste into your assistant"
                    className="max-h-[260px] overflow-y-auto whitespace-pre-wrap break-words rounded-m bg-night p-4 pb-6 font-sans text-[0.9rem] leading-relaxed text-chalk/90 ring-1 ring-line scrollbar-thin lg:max-h-[300px]"
                  >
                    {prompt}
                  </pre>
                </div>
                <button
                  data-autofocus
                  onClick={() => copy("prompt", prompt)}
                  disabled={!wallet}
                  className="mt-4 h-12 w-full rounded-m bg-flare font-semibold text-night transition-transform active:scale-[0.99] disabled:opacity-60 sm:w-auto sm:px-8"
                >
                  {copied === "prompt" ? "Copied. Now paste it into your assistant" : "Copy prompt"}
                </button>
              </div>
            ) : (
              <div id="assistant-connector" role="tabpanel" className="mt-4">
                <p className="text-sm text-muted">For assistants that take MCP connectors, like Claude, ChatGPT and Cursor. It keeps working across chats.</p>
                <div className="mt-3 flex items-stretch gap-2">
                  <code tabIndex={0} className="min-w-0 flex-1 truncate rounded-m bg-night px-4 py-3 font-sans text-sm ring-1 ring-line">
                    {connector}
                  </code>
                  <button data-autofocus onClick={() => copy("connector", connector)} disabled={!wallet} className="shrink-0 rounded-m bg-flare px-5 text-sm font-semibold text-night disabled:opacity-60">
                    {copied === "connector" ? "Copied" : "Copy URL"}
                  </button>
                </div>
                <dl className="mt-4 space-y-2.5 text-sm">
                  <Where app="Claude">Settings, Connectors, Add custom connector. Paste the URL; there&apos;s no sign-in.</Where>
                  <Where app="ChatGPT">Turn on developer mode in Settings, then create a connector with this URL.</Where>
                  <Where app="Then">Ask &ldquo;How are my Accana picks doing?&rdquo;</Where>
                </dl>
              </div>
            )}

            <p className="mt-5 max-w-[60ch] text-xs text-muted">
              Anyone you share this with can see your picks. They&apos;re public on Solana anyway. Your wallet key never leaves this browser.{" "}
              <a href="/agents.md" target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-chalk">
                What assistants read
              </a>
            </p>
          </div>

          {/* What it gets, live */}
          <aside aria-label="Preview" className="border-t border-line bg-night/50 p-5 lg:rounded-r-l lg:border-l lg:border-t-0 lg:p-7">
            <h3 className="font-display text-title">Then just ask</h3>
            <div className="mt-4 space-y-3" aria-live="polite">
              <div className="ml-auto w-fit max-w-[85%] rounded-[16px] rounded-br-[4px] bg-chalk px-4 py-2.5 text-sm font-medium text-night">How are my picks doing?</div>
              <div className="max-w-[92%] rounded-[16px] rounded-bl-[4px] bg-stand px-4 py-3 text-sm ring-1 ring-line">
                {picks ? (
                  <div className="flip-in">
                    <p className="leading-relaxed">{picks.summary}</p>
                    <PreviewPicks picks={picks} />
                  </div>
                ) : failed ? (
                  <p className="text-muted">Couldn&apos;t load your picks just now. Your assistant will retry when you ask.</p>
                ) : (
                  <div className="space-y-2" aria-label="Loading">
                    <div className="h-3 w-11/12 animate-pulse rounded bg-faint motion-reduce:animate-none" />
                    <div className="h-3 w-3/4 animate-pulse rounded bg-faint motion-reduce:animate-none" />
                  </div>
                )}
              </div>
              <p className="text-xs text-muted">{picks ? `Your live data, as your assistant will see it.` : "Loading your live data…"}</p>
            </div>

            <ul className="mt-6 space-y-2.5 border-t border-line pt-5 text-sm">
              <Can yes>Sees your picks, what they&apos;re worth now, live scores and prices</Can>
              <Can yes>Can check in at kick-off and full time, if it does reminders</Can>
              <Can>Can&apos;t place picks, cash out or move money</Can>
            </ul>
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function PreviewPicks({ picks }: { picks: AgentPicks }) {
  const rows = picks.open.slice(0, 3);
  if (!rows.length) return null;
  return (
    <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
      {rows.map((p, i) =>
        p.type === "acca" ? (
          <li key={i} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{p.name}</span>
            <span className="num shrink-0 text-xs text-muted">{p.progress}</span>
          </li>
        ) : (
          <li key={i} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">
              {p.pick}
              {p.match && <span className="text-muted">, {p.match.match}</span>}
            </span>
            <span className="num shrink-0 text-xs text-muted">{p.chance != null ? `${p.chance}% now` : p.state}</span>
          </li>
        ),
      )}
    </ul>
  );
}

function Where({ app, children }: { app: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-3">
      <dt className="font-semibold">{app}</dt>
      <dd className="text-chalk/90">{children}</dd>
    </div>
  );
}

function Can({ yes = false, children }: { yes?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <svg aria-hidden viewBox="0 0 16 16" className={`mt-0.5 h-4 w-4 shrink-0 ${yes ? "text-proof" : "text-muted"}`}>
        {yes ? (
          <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        )}
      </svg>
      <span className={yes ? "" : "text-muted"}>
        {children}
      </span>
    </li>
  );
}
