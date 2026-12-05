"use client";
import { useEffect, useRef, useState } from "react";
import { signAndSend } from "@/lib/client/api";
import { useApp } from "./store";

const TERMS = [
  "Accana is a demo on Solana devnet. Bets use test money (mUSDC) with no real-world value.",
  "You must be 18 or over, and not use Accana where online betting is illegal for you.",
  "Bets settle on-chain from public sports data; results can be delayed or corrected, and cash-out values change with the game.",
  "Your handle and your 18+ confirmation are public and stored on Solana. We don't store your email or any personal data.",
];

type Check = { state: "idle" | "checking" | "ok" | "taken" | "invalid" };

/** Create an account: handle (unique, on-chain), 18+ and the terms. The house pays the rent. */
export function Register() {
  const { signer, me, registerOpen, setRegisterOpen, pushReceipt, refreshMe } = useApp();
  const [handle, setHandle] = useState("");
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [check, setCheck] = useState<Check>({ state: "idle" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const renaming = !!me?.profile;

  useEffect(() => {
    if (registerOpen) setTimeout(() => input.current?.focus(), 50);
  }, [registerOpen]);

  useEffect(() => {
    const h = handle.trim().toLowerCase();
    if (!h) return setCheck({ state: "idle" });
    if (!/^[a-z0-9_]{3,20}$/.test(h)) return setCheck({ state: "invalid" });
    setCheck({ state: "checking" });
    const t = setTimeout(async () => {
      const r = await fetch(`/api/handle?h=${encodeURIComponent(h)}`).then((x) => x.json()).catch(() => null);
      setCheck({ state: r?.available ? "ok" : r?.valid ? "taken" : "invalid" });
    }, 350);
    return () => clearTimeout(t);
  }, [handle]);

  useEffect(() => {
    if (!registerOpen) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && !busy && setRegisterOpen(false);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [registerOpen, busy, setRegisterOpen]);

  if (!registerOpen || !signer) return null;
  const ready = check.state === "ok" && (renaming || (adult && terms)) && !busy;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const h = handle.trim().toLowerCase();
      const sig = await signAndSend(signer, renaming ? { kind: "rename", handle: h } : { kind: "register", handle: h, adult: true });
      pushReceipt({ title: renaming ? `You're now @${h}` : `Welcome, @${h}`, detail: "Saved on Solana: handle and 18+ confirmation", sig, ok: true });
      setRegisterOpen(false);
      setHandle("");
      refreshMe();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const hint =
    check.state === "ok" ? (
      <span className="text-proof">@{handle.trim().toLowerCase()} is free</span>
    ) : check.state === "taken" ? (
      <span>That handle is taken</span>
    ) : check.state === "invalid" ? (
      <span>3–20 characters: lowercase letters, numbers and _</span>
    ) : check.state === "checking" ? (
      <span className="text-muted">Checking…</span>
    ) : (
      <span className="text-muted">Shown on leaderboards and share cards</span>
    );

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-night/70 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && !busy && setRegisterOpen(false)}>
      <div role="dialog" aria-modal="true" aria-labelledby="register-title" className="sheet-up w-full max-w-md rounded-t-l bg-stand p-5 ring-1 ring-line sm:rounded-l">
        <div className="flex items-start justify-between gap-3">
          <h2 id="register-title" className="font-display text-dm leading-none">
            {renaming ? "Change your handle" : "Create your account"}
          </h2>
          <button onClick={() => setRegisterOpen(false)} disabled={busy} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full text-muted hover:text-chalk">
            ×
          </button>
        </div>
        {!renaming && <p className="mt-2 text-sm text-muted">Your bets stay in your wallet. Pick a handle and you&apos;re in; the house pays the network fees.</p>}

        <label className="mt-4 block">
          <span className="text-sm font-medium">Handle</span>
          <div className="mt-1 flex h-12 items-center rounded-m bg-night px-3 ring-1 ring-line focus-within:ring-chalk">
            <span className="text-muted">@</span>
            <input
              ref={input}
              value={handle}
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20))}
              onKeyDown={(e) => e.key === "Enter" && ready && submit()}
              placeholder="yourname"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="h-full flex-1 bg-transparent pl-1 font-medium outline-none focus-visible:outline-none placeholder:font-normal placeholder:text-muted"
            />
          </div>
          <span className="mt-1 block text-xs">{hint}</span>
        </label>

        {!renaming && (
          <div className="mt-4 space-y-1">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="h-5 w-5 accent-[var(--color-flare)]" />
              <span className="text-sm">I&apos;m 18 or over</span>
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="h-5 w-5 accent-[var(--color-flare)]" />
              <span className="text-sm">
                I accept the{" "}
                <button type="button" onClick={() => setShowTerms((s) => !s)} className="underline decoration-line underline-offset-2 hover:text-chalk">
                  terms
                </button>
              </span>
            </label>
            {showTerms && (
              <ol className="list-decimal space-y-1 rounded-m bg-night p-3 pl-7 text-xs text-muted">
                {TERMS.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            )}
          </div>
        )}

        {error && <p className="mt-3 text-sm">{error}</p>}
        <button onClick={submit} disabled={!ready} className="mt-4 h-12 w-full rounded-m bg-flare font-semibold text-night disabled:opacity-50">
          {busy ? "Saving on Solana…" : renaming ? "Change handle" : "Create account"}
        </button>
        <p className="mt-3 text-center text-xs text-muted">Stored on Solana: your handle and 18+ confirmation. No email, no personal data.</p>
      </div>
    </div>
  );
}
