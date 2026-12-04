/**
 * When a fixture's pre-match markets open: 30 h before kick-off, but never before 07:00 UTC
 * (08:00 CET) on matchday, i.e. after that morning's pool epoch (06:00–08:00 CET), so the
 * epoch can always run with every market settled. Client-safe.
 */
export const PREMATCH_HOURS = 30;
export const EPOCH_WINDOW_END_UTC = 7;

export function prematchOpensAt(kickoffIso: string, hours = PREMATCH_HOURS): number {
  const ko = new Date(kickoffIso);
  const matchdayOpen = Date.UTC(ko.getUTCFullYear(), ko.getUTCMonth(), ko.getUTCDate(), EPOCH_WINDOW_END_UTC, 0, 0);
  return Math.floor(Math.max(ko.getTime() - hours * 3600_000, matchdayOpen) / 1000);
}
