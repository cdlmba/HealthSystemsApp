import { describe, expect, it, vi } from 'vitest';
import { deliverFlagAlerts, type NotificationStore } from '../scripts/notify-flags';
import type { FlagAlertDelivery } from '../src/lib/flagAlerts';
import type { DiningPreferences, InspectedEstablishment, Restaurant } from '../src/types';

const asOf = new Date(2026, 11, 21, 18, 0, 0);

const flaggedEstablishment: InspectedEstablishment = {
  id: '71291',
  name: 'TEST DINER',
  nameLower: 'test diner',
  address: '1 MAIN ST',
  url: 'https://www1.springfieldmo.gov/foodpermits/EstInsp.aspx?est=71291',
  inspections: [
    {
      date: '2026-12-20T12:00:00',
      type: 'Routine Inspection',
      result: 'Permitted with Reinspection',
      priorityViolations: 2,
      nonpriorityViolations: 0,
      violations: [{ priority: true, text: 'No soap at hand sink' }],
    },
  ],
  latestInspectionAt: '2026-12-20T12:00:00',
  likelyRestaurant: true,
  updatedAt: '2026-12-21T12:00:00Z',
};

function makeStore(prefs?: Partial<DiningPreferences>, deliveries: FlagAlertDelivery[] = []): {
  store: NotificationStore;
  recorded: FlagAlertDelivery[];
} {
  const recorded: FlagAlertDelivery[] = [];
  const store: NotificationStore = {
    listRestaurants: async (): Promise<Restaurant[]> => [
      {
        id: 'r1',
        userId: 'alice',
        name: 'Test Diner',
        establishmentId: '71291',
        cuisine: 'American',
        priceLevel: 2,
        dietaryOptions: [],
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
    getPreferences: async () =>
      prefs
        ? {
            userId: 'alice',
            favoriteCuisines: [],
            maxPriceLevel: 4,
            dietaryNeeds: [],
            minHealthScore: 70,
            updatedAt: '2026-12-01T00:00:00Z',
            ...prefs,
          }
        : undefined,
    getUserEmail: async () => 'alice@auth.example.com',
    getEstablishments: async () => ({ '71291': flaggedEstablishment }),
    getDeliveries: async () =>
      Object.fromEntries(deliveries.map((d) => [d.establishmentId, { inspectionDate: d.inspectionDate, flagKinds: d.flagKinds }])),
    recordDelivery: async (delivery) => {
      recorded.push(delivery);
    },
  };
  return { store, recorded };
}

describe('deliverFlagAlerts', () => {
  it('sends email using Auth fallback and records delivery', async () => {
    const { store, recorded } = makeStore();
    const sendEmail = vi.fn().mockResolvedValue(undefined);
    const sendWebhook = vi.fn().mockResolvedValue(undefined);

    const summary = await deliverFlagAlerts(store, { asOf, sendEmail, sendWebhook, warn: vi.fn() });
    expect(summary).toEqual({ usersChecked: 1, usersNotified: 1, alertsSent: 1, failures: 0 });
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'alice@auth.example.com' }));
    expect(sendWebhook).toHaveBeenCalledWith(expect.objectContaining({ userId: 'alice', event: 'safe_diner.flag_alert' }));
    expect(recorded).toHaveLength(1);
    expect(recorded[0].flagKinds).toEqual(['priority', 'reinspection']);
  });

  it('skips users who opted out of flag alerts', async () => {
    const { store, recorded } = makeStore({ flagAlertsEnabled: false });
    const sendEmail = vi.fn().mockResolvedValue(undefined);

    const summary = await deliverFlagAlerts(store, { asOf, sendEmail, warn: vi.fn() });
    expect(summary.usersNotified).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(recorded).toHaveLength(0);
  });

  it('does not record delivery when no transport is configured', async () => {
    const { store, recorded } = makeStore();
    const warn = vi.fn();

    const summary = await deliverFlagAlerts(store, { asOf, warn });
    expect(summary.usersNotified).toBe(0);
    expect(warn).toHaveBeenCalledOnce();
    expect(recorded).toHaveLength(0);
  });

  it('does not record delivery when email transport fails', async () => {
    const { store, recorded } = makeStore({ alertEmail: 'custom@example.com' });
    const sendEmail = vi.fn().mockRejectedValue(new Error('Resend 500'));
    const warn = vi.fn();

    const summary = await deliverFlagAlerts(store, { asOf, sendEmail, warn });
    expect(summary.failures).toBe(1);
    expect(summary.usersNotified).toBe(0);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'custom@example.com' }));
    expect(recorded).toHaveLength(0);
    expect(warn).toHaveBeenCalledOnce();
  });
});
