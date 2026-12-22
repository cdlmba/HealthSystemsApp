// Decides when the scheduled import has to look past the county feed.
//
// The feed only lists reports from the last 7 days. If the previous successful
// sync is older than that (failed runs, the schedule paused or disabled),
// reports published in between never appear in the feed again. Each
// establishment's history page still has them, so the import re-syncs every
// known establishment to recover what it missed.

export const FEED_WINDOW_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
// A day of margin: the feed's window follows county-local calendar days, and
// scheduled runs can start late.
const GAP_AFTER_MS = (FEED_WINDOW_DAYS - 1) * DAY_MS;

/**
 * True when reports may have dropped out of the feed since the last
 * successful sync. A first run (no previous sync) has nothing to recover.
 */
export function hasCoverageGap(lastSyncAt: string | null | undefined, now: Date): boolean {
  if (!lastSyncAt) return false;
  const last = Date.parse(lastSyncAt);
  if (Number.isNaN(last)) return true;
  return now.getTime() - last > GAP_AFTER_MS;
}

/** Whole days since the last successful sync, for log messages. */
export function daysSince(lastSyncAt: string, now: Date): number {
  return Math.floor((now.getTime() - Date.parse(lastSyncAt)) / DAY_MS);
}
