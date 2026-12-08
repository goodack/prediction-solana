// Runs in the browser before the app is interactive (Next.js instrumentation-client convention).
import posthog from "posthog-js";

const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;

if (key) {
  try {
    posthog.init(key, {
      // Sent through our own domain (rewrites in next.config.ts) so ad blockers don't drop it
      api_host: "/ingest",
      ui_host: "https://eu.posthog.com",
      // pageviews on client-side navigation, pageleave, web vitals, sensible current defaults
      defaults: "2026-08-30",
      person_profiles: "identified_only",
      session_recording: { maskAllInputs: true },
    });
    // The PostHog project may hold other sites too: tag everything so Accana filters cleanly
    posthog.register({ app: "accana", wallet_kind: "guest", wallet_app: "Guest wallet" });
  } catch {
    /* analytics must never break the app */
  }
}
