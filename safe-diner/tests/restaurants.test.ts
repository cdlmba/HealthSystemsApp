import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  hasNewConcern,
  healthScore,
  inspectionFlags,
  inspectionScore,
  parseEstablishmentId,
  rankRestaurants,
  summarizeRatings,
  userRatings,
} from '../src/lib/restaurants';
import { averageText, ratingText } from '../src/components/Ratings';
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
    expect(inspectionScore(inspection({ result: 'Suspend, Public Permit suspended due to lack of hot water.' }))).toBe(0);
  });

  it('weights recent inspections most and returns null without data', () => {
    expect(healthScore(establishment('1', [inspection({ priorityViolations: 2 }), inspection({}), inspection({})]))).toBe(86);
    expect(healthScore(establishment('1', []))).toBeNull();
    expect(healthScore(undefined)).toBeNull();
  });

  it('scores the newest inspections even if the stored list is unsorted', () => {
    expect(
      healthScore(
        establishment('1', [
          inspection({ date: '2026-01-01T10:00:00', priorityViolations: 2 }),
          inspection({ date: '2026-12-16T12:00:00' }),
          inspection({ date: '2026-06-01T10:00:00' }),
        ]),
      ),
    ).toBe(96);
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

  it('only flags violations from this week, but keeps flagging a suspended or closed permit', () => {
    const old = inspectionFlags(
      establishment('1', [
        inspection({
          date: '2026-10-01T10:00:00',
          result: 'Permitted with Reinspection',
          priorityViolations: 2,
          violations: [{ priority: true, text: 'No soap at hand sink. Repeat violation.' }],
        }),
      ]),
      asOf,
    );
    expect(old).toEqual([]);

    const closed = inspectionFlags(establishment('1', [inspection({ date: '2026-10-01T10:00:00', result: 'Suspended' })]), asOf);
    expect(closed.map((f) => f.kind)).toEqual(['closed']);
  });

  it('counts a concern only when it comes from this week', () => {
    const flagsFor = (overrides: Partial<InspectionRecord>) =>
      inspectionFlags(establishment('1', [inspection(overrides)]), asOf);
    expect(hasNewConcern(flagsFor({ date: '2026-12-20T09:00:00', priorityViolations: 1 }))).toBe(true);
    expect(hasNewConcern(flagsFor({ date: '2026-12-20T09:00:00' }))).toBe(false);
    expect(hasNewConcern(flagsFor({ date: '2026-10-01T10:00:00', result: 'Suspended' }))).toBe(false);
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

  it('excludes restaurants with no health score and county suspend results', () => {
    const ranked = rankRestaurants(
      [
        restaurant({ name: 'Unlinked', dietaryOptions: ['Vegan'] }),
        restaurant({ name: 'No history', establishmentId: '9', dietaryOptions: ['Vegan'] }),
        restaurant({ name: 'Suspended permit', establishmentId: '4', dietaryOptions: ['Vegan'] }),
      ],
      {
        ...establishments,
        '4': establishment('4', [inspection({ result: 'Suspend, Public Facility voluntarily closed due to no running water.' })]),
        '9': establishment('9', []),
      },
      { ...DEFAULT_PREFERENCES, dietaryNeeds: ['Vegan'] },
      asOf,
    );
    expect(ranked.every((r) => !r.recommended)).toBe(true);
    expect(ranked.find((r) => r.restaurant.name === 'Unlinked')!.blockers[0]).toMatch(/no health score/);
    expect(ranked.find((r) => r.restaurant.name === 'No history')!.blockers[0]).toMatch(/No inspection history/);
    expect(ranked.find((r) => r.restaurant.name === 'Suspended permit')!.blockers).toContain(
      'Latest county result: Suspend, Public Facility voluntarily closed due to no running water.',
    );
  });

  it('ranks a higher personal rating above an otherwise equal restaurant', () => {
    const ranked = rankRestaurants(
      [
        restaurant({ name: 'Liked', establishmentId: '1', personalRating: 5 }),
        restaurant({ name: 'Unrated', establishmentId: '1' }),
        restaurant({ name: 'Disliked', establishmentId: '1', personalRating: 1 }),
      ],
      establishments,
      DEFAULT_PREFERENCES,
      asOf,
    );
    expect(ranked.map((r) => r.restaurant.name)).toEqual(['Liked', 'Unrated', 'Disliked']);
    expect(ranked.every((r) => r.recommended)).toBe(true);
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

describe('ratings', () => {
  it('averages ratings per county record and ignores invalid values', () => {
    const summary = summarizeRatings([
      { establishmentId: '1', rating: 5 },
      { establishmentId: '1', rating: 4 },
      { establishmentId: '1', rating: 4 },
      { establishmentId: '2', rating: 2 },
      { establishmentId: '2', rating: 9 },
      { establishmentId: '', rating: 5 },
    ]);
    expect(summary['1'].count).toBe(3);
    expect(summary['1'].average).toBeCloseTo(4.333, 3);
    expect(summary['2']).toEqual({ average: 2, count: 1 });
    expect(Object.keys(summary)).toEqual(['1', '2']);
  });

  it('shares one rating per linked record, preferring the latest update', () => {
    expect(
      userRatings([
        restaurant({ name: 'A', establishmentId: '1', personalRating: 2, updatedAt: '2026-12-01T00:00:00Z' }),
        restaurant({ id: 'b', name: 'B', establishmentId: '1', personalRating: 5, updatedAt: '2026-12-10T00:00:00Z' }),
        restaurant({ name: 'Unrated', establishmentId: '2' }),
        restaurant({ name: 'Unlinked', personalRating: 4 }),
      ]),
    ).toEqual({ '1': 5 });
  });

  it('describes personal and average ratings', () => {
    expect(ratingText(4, { average: 4.25, count: 6 })).toBe('You ★ 4 · Avg ★ 4.3 (6)');
    expect(ratingText(undefined, { average: 3, count: 1 })).toBe('Avg ★ 3.0 (1)');
    expect(ratingText(undefined, undefined)).toBe('');
    expect(averageText(true, { average: 4.5, count: 2 })).toBe('Diners average ★ 4.5 from 2 diners.');
    expect(averageText(true, undefined)).toBe('No diners have rated this place yet.');
    expect(averageText(false, undefined)).toMatch(/Link a county record/);
  });
});
