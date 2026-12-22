import { FEED_WINDOW_DAYS } from './syncCoverage';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export interface SyncFreshness {
  formatted: string;
  relative: string;
  stale: boolean;
}

/**
 * Formats when county inspection data was last synced, returning a readable
 * timestamp, relative age, and whether it is older than the county's 7-day feed window.
 */
export function formatSyncFreshness(
  updatedAt: string | null | undefined,
  now: Date = new Date(),
): SyncFreshness | null {
  if (!updatedAt) return null;
  const parsed = Date.parse(updatedAt);
  if (Number.isNaN(parsed)) return null;

  const updated = new Date(parsed);
  const sameYear = updated.getFullYear() === now.getFullYear();
  const formatted = updated.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  });

  const ageMs = now.getTime() - parsed;
  let relative: string;
  if (ageMs < MINUTE_MS) {
    relative = 'just now';
  } else if (ageMs < HOUR_MS) {
    const minutes = Math.floor(ageMs / MINUTE_MS);
    relative = `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  } else if (ageMs < DAY_MS) {
    const hours = Math.floor(ageMs / HOUR_MS);
    relative = `${hours} hour${hours === 1 ? '' : 's'} ago`;
  } else {
    const days = Math.floor(ageMs / DAY_MS);
    relative = days === 1 ? 'yesterday' : `${days} days ago`;
  }

  return {
    formatted,
    relative,
    stale: ageMs > FEED_WINDOW_DAYS * DAY_MS,
  };
}
