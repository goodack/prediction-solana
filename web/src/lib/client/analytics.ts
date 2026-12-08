"use client";
/**
 * Product analytics (PostHog). Initialised in src/instrumentation-client.ts; every call here is a
 * no-op when NEXT_PUBLIC_POSTHOG_KEY isn't set (local dev, forks), and never throws into the app.
 *
 * Who is who: a tester is identified by their guest (burner) wallet address, which is created on
 * first visit and kept in localStorage, so the PostHog person id matches what you see on Solscan.
 * A connected wallet (Phantom, Solflare…) is added to that person as `connected_wallet`.
 */
import posthog from "posthog-js";
import type { AppSigner } from "./signer";

export const analyticsOn = () => !!process.env.NEXT_PUBLIC_POSTHOG_KEY && typeof window !== "undefined";

export function track(event: string, props?: Record<string, unknown>) {
  if (!analyticsOn()) return;
  try {
    posthog.capture(event, props);
  } catch {
    /* analytics must never break the app */
  }
}

/** Guest wallet: the stable identity for this browser. */
export function identifyGuest(guest: AppSigner) {
  if (!analyticsOn()) return;
  try {
    const id = guest.publicKey.toBase58();
    if (posthog.get_distinct_id() !== id) posthog.identify(id, { guest_wallet: id });
  } catch {
    /* ignore */
  }
}

/** A wallet app connected (or reconnected silently): attach it to the same person. */
export function noteConnectedWallet(signer: AppSigner, silent: boolean) {
  if (!analyticsOn()) return;
  try {
    const address = signer.publicKey.toBase58();
    posthog.setPersonProperties({ connected_wallet: address, wallet_app: signer.label });
    posthog.register({ wallet_kind: "wallet", wallet_app: signer.label });
    track(silent ? "wallet_reconnected" : "wallet_connected", { wallet_app: signer.label, wallet: address });
  } catch {
    /* ignore */
  }
}

export function noteDisconnected() {
  if (!analyticsOn()) return;
  try {
    posthog.register({ wallet_kind: "guest", wallet_app: "Guest wallet" });
    track("wallet_disconnected");
  } catch {
    /* ignore */
  }
}
