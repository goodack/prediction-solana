/**
 * When a fixture's pre-match markets open: 48 h before kick-off, so a whole weekend's acca can
 * be built on Friday evening. (The daily epoch values markets that haven't kicked off at cost,
 * so open markets don't block it.) Client-safe.
 */
export const PREMATCH_HOURS = 48;

export function prematchOpensAt(kickoffIso: string, hours = PREMATCH_HOURS): number {
  return Math.floor((new Date(kickoffIso).getTime() - hours * 3600_000) / 1000);
}
