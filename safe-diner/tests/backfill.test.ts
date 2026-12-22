import { describe, expect, it } from 'vitest';
import {
  isCountyId,
  linkedIdsMissingHistory,
  needsHistoryBackfill,
  uniqueCountyIds,
} from '../src/lib/backfill';

describe('history backfill', () => {
  it('accepts county establishment IDs and rejects other values', () => {
    expect(isCountyId('60306')).toBe(true);
    expect(isCountyId('71291')).toBe(true);
    expect(isCountyId('abc')).toBe(false);
    expect(isCountyId('')).toBe(false);
    expect(isCountyId(undefined)).toBe(false);
  });

  it('needs a backfill when the county record is missing or has no inspections', () => {
    expect(needsHistoryBackfill(undefined)).toBe(true);
    expect(needsHistoryBackfill({ inspections: [] })).toBe(true);
    expect(needsHistoryBackfill({ inspections: [{ date: '2026-09-01T11:30:00' }] })).toBe(false);
  });

  it('collects unique county IDs from saved restaurants', () => {
    expect(uniqueCountyIds(['60306', undefined, '60306', 'nope', '59877', null])).toEqual(['60306', '59877']);
  });

  it('flags linked restaurants whose history is not loaded yet', () => {
    expect(
      linkedIdsMissingHistory(['60306', '71291', '60306', 'bad'], {
        '71291': { inspections: [{ date: '2026-12-21T16:22:00' }] },
        '60306': { inspections: [] },
      }),
    ).toEqual(['60306']);
  });

  it('does not flag a linked restaurant that already has history', () => {
    expect(
      linkedIdsMissingHistory(['71291'], {
        '71291': { inspections: [{ date: '2026-12-21T16:22:00' }] },
      }),
    ).toEqual([]);
  });
});
