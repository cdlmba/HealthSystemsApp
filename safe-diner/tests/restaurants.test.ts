import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  healthScore,
  inspectionFlags,
  inspectionScore,
  isReportThisWeek,
  parseEstablishmentId,
  parseInspectionDate,
  rankRestaurants,
  reportsThisWeek,
  titleCase,
  toInspectionStamp,
  weekCutoff,
} from '../src/lib/restaurants';
import type { InspectedEstablishment, InspectionRecord, Restaurant } from '../src/types';

const inspection = (overrides: Partial<InspectionRecord>): InspectionRecord => ({
  date: '2026-12-16T12:00:00',
  type: 'Routine Inspection',
  result: 'Active',
  priorityViolations: 0,
  nonpriorityViolations: 0,
  violations: [],
  ...overrides,
});

const establishment = (id: string, inspections: InspectionRecord[]): InspectedEstablishment => ({
  id,
  name: `PLACE ${id}`,
  nameLower: `place ${id}`,
  address: '1 MAIN ST SPRINGFIELD',
  url: '',
  inspections,
  latestInspectionAt: inspections[0]?.date ?? null,
  likelyRestaurant: true,
  updatedAt: '2026-12-21T12:00:00Z',
});

const restaurant = (overrides: Partial<Restaurant>): Restaurant => ({
  id: overrides.establishmentId ?? overrides.name,
  userId: 'u',
  name: 'Place',
  cuisine: 'American',
  priceLevel: 2,
  dietaryOptions: [],
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

const asOf = new Date(2026, 11, 21, 18, 0, 0);

describe('health score', () => {
  it('weighs priority violations more than nonpriority', () => {
    expect(inspectionScore(inspection({ priorityViolations: 1 }))).toBe(88);
    expect(inspectionScore(inspection({ nonpriorityViolations: 1 }))).toBe(96);
    expect(inspectionScore(inspection({ result: 'Permitted with Reinspection', priorityViolations: 2 }))).toBe(66);
    expect(inspectionScore(inspection({ result: 'Suspended' }))).toBe(0);
  });

  it('weights recent inspections most and returns null without data', () => {
    expect(healthScore(establishment('1', [inspection({ priorityViolations: 2 }), inspection({}), inspection({})]))).toBe(86);
    expect(healthScore(establishment('1', []))).toBeNull();
    expect(healthScore(undefined)).toBeNull();
  });
});

describe('flags', () => {
  it('flags new, priority, reinspection, and repeat issues', () => {
    const flags = inspectionFlags(
      establishment('1', [
        inspection({
          date: '2026-12-21T16:22:00',
          result: 'Permitted with Reinspection',
          priorityViolations: 1,
          violations: [{ priority: true, text: 'Sanitizer too strong. Repeat issue.' }],
        }),
      ]),
      asOf,
    );
    expect(flags.map((f) => f.kind)).toEqual(['new-report', 'priority', 'reinspection', 'repeat']);
  });

  it('does not flag old clean reports', () => {
    expect(inspectionFlags(establishment('1', [inspection({ date: '2026-10-01T10:00:00' })]), asOf)).toEqual([]);
  });
});

describe('recommendations', () => {
  const establishments = {
    '1': establishment('1', [inspection({})]),
    '2': establishment('2', [inspection({ priorityViolations: 4 })]),
    '3': establishment('3', [inspection({ result: 'Suspended' })]),
  };

  it('excludes low scores, closures, and missing dietary needs, with reasons', () => {
    const ranked = rankRestaurants(
      [
        restaurant({ name: 'Clean', establishmentId: '1', dietaryOptions: ['Vegan'] }),
        restaurant({ name: 'Dirty', establishmentId: '2', dietaryOptions: ['Vegan'] }),
        restaurant({ name: 'Closed', establishmentId: '3', dietaryOptions: ['Vegan'] }),
        restaurant({ name: 'No vegan', establishmentId: '1' }),
      ],
      establishments,
      { ...DEFAULT_PREFERENCES, dietaryNeeds: ['Vegan'] },
      asOf,
    );
    expect(ranked.filter((r) => r.recommended).map((r) => r.restaurant.name)).toEqual(['Clean']);
    expect(ranked.find((r) => r.restaurant.name === 'Dirty')!.blockers[0]).toMatch(/below your minimum/);
    expect(ranked.find((r) => r.restaurant.name === 'Closed')!.blockers).toContain('Latest county result: Suspended');
    expect(ranked.find((r) => r.restaurant.name === 'No vegan')!.blockers).toContain("Doesn't offer Vegan");
  });

  it('ranks favorite cuisines and budget fits higher without hiding pricier places', () => {
    const ranked = rankRestaurants(
      [
        restaurant({ name: 'Pricey Thai', establishmentId: '1', cuisine: 'Thai', priceLevel: 4 }),
        restaurant({ name: 'Cheap Thai', establishmentId: '1', cuisine: 'Thai', priceLevel: 1 }),
        restaurant({ name: 'Cheap Pizza', establishmentId: '1', cuisine: 'Pizza', priceLevel: 1 }),
      ],
      establishments,
      { ...DEFAULT_PREFERENCES, favoriteCuisines: ['Thai'], maxPriceLevel: 2 },
      asOf,
    );
    expect(ranked.map((r) => r.restaurant.name)).toEqual(['Cheap Thai', 'Cheap Pizza', 'Pricey Thai']);
    expect(ranked.every((r) => r.recommended)).toBe(true);
  });

  it('reads county IDs from links', () => {
    expect(parseEstablishmentId('https://www1.springfieldmo.gov/foodpermits/EstInsp.aspx?est=71291')).toBe('71291');
    expect(parseEstablishmentId(' 59998 ')).toBe('59998');
    expect(parseEstablishmentId('Dublins Pass')).toBeNull();
  });
});

describe('inspection score edge cases', () => {
  it('clamps at zero and deducts for required reinspections', () => {
    expect(inspectionScore(inspection({ priorityViolations: 10 }))).toBe(0);
    expect(inspectionScore(inspection({ result: 'Permitted with Reinspection', nonpriorityViolations: 1 }))).toBe(86);
  });

  it('scores closures and revocations as zero', () => {
    expect(inspectionScore(inspection({ result: 'Closed' }))).toBe(0);
    expect(inspectionScore(inspection({ result: 'Permit Revoked' }))).toBe(0);
  });

  it('renormalizes weights for fewer than three inspections and ignores older ones', () => {
    expect(healthScore(establishment('1', [inspection({ priorityViolations: 1 })]))).toBe(88);
    // (88 × 0.6 + 100 × 0.25) / 0.85
    expect(healthScore(establishment('1', [inspection({ priorityViolations: 1 }), inspection({})]))).toBe(92);
    expect(
      healthScore(establishment('1', [inspection({}), inspection({}), inspection({}), inspection({ result: 'Suspended' })])),
    ).toBe(100);
  });
});

describe('weekly window', () => {
  it('includes reports up to exactly seven days old and up to a day ahead', () => {
    expect(isReportThisWeek(inspection({ date: '2026-12-14T18:00:00' }), asOf)).toBe(true);
    expect(isReportThisWeek(inspection({ date: '2026-12-14T17:59:59' }), asOf)).toBe(false);
    expect(isReportThisWeek(inspection({ date: '2026-12-22T17:59:00' }), asOf)).toBe(true);
    expect(isReportThisWeek(inspection({ date: '2026-12-22T18:00:01' }), asOf)).toBe(false);
  });

  it('computes the cutoff in county local time', () => {
    expect(weekCutoff(asOf)).toBe('2026-12-14T18:00:00');
    expect(toInspectionStamp(parseInspectionDate('2026-03-04T05:06:07'))).toBe('2026-03-04T05:06:07');
    expect(toInspectionStamp(parseInspectionDate('2026-03-04'))).toBe('2026-03-04T00:00:00');
  });

  it('lists establishments with a report this week, newest first', () => {
    const found = reportsThisWeek(
      [
        establishment('old', [inspection({ date: '2026-12-01T10:00:00' })]),
        establishment('mid', [inspection({ date: '2026-12-18T10:00:00' })]),
        establishment('none', []),
        establishment('new', [inspection({ date: '2026-12-21T10:00:00' })]),
      ],
      asOf,
    );
    expect(found.map((e) => e.id)).toEqual(['new', 'mid']);
  });
});

describe('flag edge cases', () => {
  it('flags closures and pluralizes priority counts', () => {
    expect(inspectionFlags(establishment('1', [inspection({ date: '2026-10-01T10:00:00', result: 'Suspended' })]), asOf)).toEqual([
      { kind: 'closed', label: 'Suspended', severity: 'danger' },
    ]);
    const labels = (n: number) =>
      inspectionFlags(establishment('1', [inspection({ date: '2026-10-01T10:00:00', priorityViolations: n })]), asOf)[0].label;
    expect(labels(1)).toBe('1 priority violation');
    expect(labels(3)).toBe('3 priority violations');
  });

  it('only looks at the latest inspection', () => {
    const history = [
      inspection({ date: '2026-10-01T10:00:00' }),
      inspection({ date: '2026-06-01T10:00:00', result: 'Suspended', priorityViolations: 5 }),
    ];
    expect(inspectionFlags(establishment('1', history), asOf)).toEqual([]);
    expect(inspectionFlags(undefined, asOf)).toEqual([]);
  });
});

describe('recommendation edge cases', () => {
  const establishments = {
    clean: establishment('clean', [inspection({})]),
    // 100 − 2 × 12 − 4 = 72
    fair: establishment('fair', [inspection({ priorityViolations: 2, nonpriorityViolations: 1 })]),
  };

  it('does not block restaurants without inspection data and scores them neutrally', () => {
    const [unlinked, loading] = rankRestaurants(
      [restaurant({ name: 'Unlinked' }), restaurant({ name: 'Loading', establishmentId: 'missing' })],
      establishments,
      DEFAULT_PREFERENCES,
      asOf,
    );
    expect(unlinked).toMatchObject({ health: null, recommended: true, blockers: [], flags: [], score: 73 });
    expect(unlinked.reasons).toEqual(['Not linked to a county record', 'Within budget']);
    expect(loading.reasons[0]).toBe('Inspection history loading');
    expect(loading.recommended).toBe(true);
  });

  it('treats the minimum health score as inclusive', () => {
    const rank = (minHealthScore: number) =>
      rankRestaurants([restaurant({ establishmentId: 'fair' })], establishments, { ...DEFAULT_PREFERENCES, minHealthScore }, asOf)[0];
    expect(rank(72).recommended).toBe(true);
    expect(rank(73).blockers).toEqual(['Health score below your minimum of 73']);
  });

  it('combines health, cuisine, budget, dietary fit, and rating into the score with reasons', () => {
    const [ranked] = rankRestaurants(
      [restaurant({ establishmentId: 'clean', cuisine: 'Thai', priceLevel: 3, personalRating: 5 })],
      establishments,
      { ...DEFAULT_PREFERENCES, favoriteCuisines: ['Thai'], maxPriceLevel: 2 },
      asOf,
    );
    // 0.45 × 100 + 0.15 × 100 + 0.15 × 60 + 0.15 × 100 + 0.1 × 100
    expect(ranked.score).toBe(94);
    expect(ranked.reasons).toEqual(['Health score 100', 'Favorite cuisine', 'Above your $$ budget', 'You rated it 5/5']);
  });

  it('lists every missing dietary need and notes when all are met', () => {
    const [fits, partial] = rankRestaurants(
      [
        restaurant({ name: 'Fits', establishmentId: 'clean', dietaryOptions: ['Vegan', 'Gluten-free', 'Halal'] }),
        restaurant({ name: 'Partial', establishmentId: 'clean', dietaryOptions: ['Vegan'] }),
      ],
      establishments,
      { ...DEFAULT_PREFERENCES, dietaryNeeds: ['Vegan', 'Gluten-free'] },
      asOf,
    );
    expect(fits.reasons).toContain('Fits Vegan, Gluten-free');
    expect(partial.blockers).toEqual(["Doesn't offer Gluten-free"]);
  });

  it('ranks every recommended restaurant above blocked ones, whatever the score', () => {
    const ranked = rankRestaurants(
      [
        restaurant({ name: 'Blocked', establishmentId: 'clean', cuisine: 'Thai', personalRating: 5 }),
        restaurant({ name: 'Allowed', cuisine: 'Pizza', dietaryOptions: ['Vegan'] }),
      ],
      establishments,
      { ...DEFAULT_PREFERENCES, favoriteCuisines: ['Thai'], dietaryNeeds: ['Vegan'] },
      asOf,
    );
    expect(ranked.map((r) => r.restaurant.name)).toEqual(['Allowed', 'Blocked']);
    expect(ranked[1].score).toBeGreaterThan(ranked[0].score);
  });
});

describe('display helpers', () => {
  it('reads county IDs from any query position and rejects oversized IDs', () => {
    expect(parseEstablishmentId('EstInsp.aspx?foo=1&est=123')).toBe('123');
    expect(parseEstablishmentId('1234567890123')).toBeNull();
    expect(parseEstablishmentId('')).toBeNull();
  });

  it('title-cases county names', () => {
    expect(titleCase('DUBLINS PASS')).toBe('Dublins Pass');
    expect(titleCase("ALLI'S FAMILY RESTAURANT")).toBe("Alli's Family Restaurant");
    expect(titleCase('BAR-B-Q & GRILL (WEST)')).toBe('Bar-B-Q & Grill (West)');
  });
});
