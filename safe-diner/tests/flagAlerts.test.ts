import { describe, expect, it } from 'vitest';
import {
  findNewFlagAlerts,
  formatFlagAlertEmail,
  formatFlagAlertNotification,
  isValidAlertEmail,
} from '../src/lib/flagAlerts';
import type { InspectedEstablishment, InspectionRecord, Restaurant } from '../src/types';

const asOf = new Date(2026, 11, 21, 18, 0, 0);

const makeInspection = (overrides: Partial<InspectionRecord> = {}): InspectionRecord => ({
  date: '2026-12-20T12:00:00',
  type: 'Routine Inspection',
  result: 'Active',
  priorityViolations: 0,
  nonpriorityViolations: 0,
  violations: [],
  ...overrides,
});

const makeEstablishment = (id: string, inspections: InspectionRecord[]): InspectedEstablishment => ({
  id,
  name: `SPOT ${id}`,
  nameLower: `spot ${id}`,
  address: '1 MAIN ST',
  url: `https://www1.springfieldmo.gov/foodpermits/EstInsp.aspx?est=${id}`,
  inspections,
  latestInspectionAt: inspections[0]?.date ?? null,
  likelyRestaurant: true,
  updatedAt: '2026-12-21T12:00:00Z',
});

const makeRestaurant = (overrides: Partial<Restaurant>): Restaurant => ({
  id: overrides.establishmentId ?? 'r1',
  userId: 'alice',
  name: 'Test Spot',
  cuisine: 'American',
  priceLevel: 2,
  dietaryOptions: [],
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

describe('flagAlerts', () => {
  it('validates alert email addresses', () => {
    expect(isValidAlertEmail('alice@example.com')).toBe(true);
    expect(isValidAlertEmail('  alice+alerts@sub.example.org ')).toBe(true);
    expect(isValidAlertEmail('')).toBe(false);
    expect(isValidAlertEmail('not-an-email')).toBe(false);
    expect(isValidAlertEmail('a@b')).toBe(false);
  });

  it('finds new concerning flags and deduplicates by establishmentId', () => {
    const establishments = {
      '1': makeEstablishment('1', [
        makeInspection({
          priorityViolations: 2,
          violations: [{ priority: true, text: 'Improper cold holding' }],
        }),
      ]),
      '2': makeEstablishment('2', [makeInspection({ priorityViolations: 0 })]),
      '3': makeEstablishment('3', [makeInspection({ date: '2026-10-01T10:00:00', result: 'Suspended' })]),
    };
    const restaurants = [
      makeRestaurant({ id: 'a', name: 'Cafe One', establishmentId: '1' }),
      makeRestaurant({ id: 'b', name: 'Cafe One Duplicate', establishmentId: '1' }),
      makeRestaurant({ id: 'c', name: 'Clean Place', establishmentId: '2' }),
      makeRestaurant({ id: 'd', name: 'Closed Place', establishmentId: '3' }),
    ];

    const alerts = findNewFlagAlerts(restaurants, establishments, {}, asOf);
    expect(alerts.map((a) => a.restaurantName)).toEqual(['Cafe One', 'Closed Place']);
  });

  it('skips already-delivered alerts for the same inspection and flag kinds, but re-alerts on new kind or date', () => {
    const establishments = {
      '1': makeEstablishment('1', [
        makeInspection({ date: '2026-12-20T12:00:00', priorityViolations: 1, result: 'Permitted with Reinspection' }),
      ]),
    };
    const restaurants = [makeRestaurant({ name: 'Cafe One', establishmentId: '1' })];

    expect(
      findNewFlagAlerts(
        restaurants,
        establishments,
        { '1': { inspectionDate: '2026-12-20T12:00:00', flagKinds: ['priority', 'reinspection'] } },
        asOf,
      ),
    ).toEqual([]);

    expect(
      findNewFlagAlerts(
        restaurants,
        establishments,
        { '1': { inspectionDate: '2026-12-20T12:00:00', flagKinds: ['priority'] } },
        asOf,
      ),
    ).toHaveLength(1);

    expect(
      findNewFlagAlerts(
        restaurants,
        establishments,
        { '1': { inspectionDate: '2026-12-10T12:00:00', flagKinds: ['priority', 'reinspection'] } },
        asOf,
      ),
    ).toHaveLength(1);
  });

  it('escapes HTML in formatted alert emails and builds notification text', () => {
    const alerts = findNewFlagAlerts(
      [makeRestaurant({ name: 'Joe <Best> & "Grill"', establishmentId: '1' })],
      {
        '1': makeEstablishment('1', [
          makeInspection({
            priorityViolations: 1,
            violations: [{ priority: true, text: '<script>alert(1)</script> sanitizer missing' }],
          }),
        ]),
      },
      {},
      asOf,
    );

    const email = formatFlagAlertEmail(alerts, 'https://safe-diner.pages.dev');
    expect(email.subject).toContain('Joe <Best> & "Grill"');
    expect(email.html).toContain('Joe &lt;Best&gt; &amp; &quot;Grill&quot;');
    expect(email.html).not.toContain('<script>');
    expect(email.text).toContain('https://safe-diner.pages.dev');

    const notification = formatFlagAlertNotification(alerts);
    expect(notification.title).toContain('Safe Diner alert');
    expect(notification.body).toContain('1 priority violation');
  });
});
