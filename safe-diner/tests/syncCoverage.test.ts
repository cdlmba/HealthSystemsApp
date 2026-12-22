import { describe, expect, it } from 'vitest';
import { daysSince, hasCoverageGap } from '../src/lib/syncCoverage';

const now = new Date('2026-12-21T12:15:00Z');

describe('coverage gaps', () => {
  it('has no gap on the first run', () => {
    expect(hasCoverageGap(undefined, now)).toBe(false);
    expect(hasCoverageGap(null, now)).toBe(false);
  });

  it('has no gap after daily or weekly-ish runs inside the window', () => {
    expect(hasCoverageGap('2026-12-20T12:15:00Z', now)).toBe(false);
    expect(hasCoverageGap('2026-12-15T13:00:00Z', now)).toBe(false);
  });

  it('flags a gap once the last sync is close to falling out of the feed', () => {
    expect(hasCoverageGap('2026-12-15T12:00:00Z', now)).toBe(true);
    expect(hasCoverageGap('2026-12-01T12:15:00Z', now)).toBe(true);
  });

  it('treats an unreadable timestamp as a gap', () => {
    expect(hasCoverageGap('not a date', now)).toBe(true);
  });

  it('counts whole days since the last sync', () => {
    expect(daysSince('2026-12-11T12:15:00Z', now)).toBe(10);
  });
});
