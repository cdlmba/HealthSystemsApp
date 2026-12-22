import { describe, expect, it } from 'vitest';
import { formatSyncFreshness } from '../src/lib/freshness';

const now = new Date('2026-12-21T18:00:00Z');

describe('formatSyncFreshness', () => {
  it('returns null for missing or invalid timestamps', () => {
    expect(formatSyncFreshness(null, now)).toBeNull();
    expect(formatSyncFreshness(undefined, now)).toBeNull();
    expect(formatSyncFreshness('', now)).toBeNull();
    expect(formatSyncFreshness('not-a-date', now)).toBeNull();
  });

  it('formats recent syncs with relative age', () => {
    expect(formatSyncFreshness('2026-12-21T17:59:30Z', now)?.relative).toBe('just now');
    expect(formatSyncFreshness('2026-12-21T17:58:00Z', now)?.relative).toBe('2 minutes ago');
    expect(formatSyncFreshness('2026-12-21T17:00:00Z', now)?.relative).toBe('1 hour ago');
    expect(formatSyncFreshness('2026-12-21T14:00:00Z', now)?.relative).toBe('4 hours ago');
    expect(formatSyncFreshness('2026-12-20T12:00:00Z', now)?.relative).toBe('yesterday');
    expect(formatSyncFreshness('2026-12-18T12:00:00Z', now)?.relative).toBe('3 days ago');
  });

  it('includes year when updated in a different year', () => {
    const result = formatSyncFreshness('2025-12-20T18:00:00Z', now);
    expect(result?.formatted).toContain('2025');
    expect(result?.stale).toBe(true);
  });

  it('flags data as stale only after 7 days', () => {
    expect(formatSyncFreshness('2026-12-14T18:00:00Z', now)?.stale).toBe(false);
    expect(formatSyncFreshness('2026-12-14T17:59:59Z', now)?.stale).toBe(true);
  });
});
