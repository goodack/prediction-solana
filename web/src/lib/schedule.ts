/**
 * When a fixture's pre-match markets open: 48 h before kick-off, so a whole weekend's acca can
 * be built on Friday evening. (The daily epoch values markets that haven't kicked off at cost,
 * so open markets don't block it.) Client-safe.
 */
export const PREMATCH_HOURS = 48;

export function prematchOpensAt(kickoffIso: string, hours = PREMATCH_HOURS): number {
  return Math.floor((new Date(kickoffIso).getTime() - hours * 3600_000) / 1000);
}

/** When markets open for a league's fixture: flagship 48 h, other covered leagues their own
 * window, on-demand leagues from 48 h (when someone taps "Open betting"). */
export function opensAtFor(lg: { auto: boolean; autoHours?: number } | undefined, kickoffIso: string): number {
  return prematchOpensAt(kickoffIso, lg?.auto ? PREMATCH_HOURS : (lg?.autoHours ?? PREMATCH_HOURS));
}
