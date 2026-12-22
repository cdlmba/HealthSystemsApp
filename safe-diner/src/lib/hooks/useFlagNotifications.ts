import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  findNewFlagAlerts,
  formatFlagAlertNotification,
  type FlagAlertDelivery,
} from '../flagAlerts';
import type { AppUser, InspectedEstablishment, Restaurant } from '../../types';

const BROWSER_ALERTS_KEY = 'safe_diner_browser_alerts';
const seenKey = (uid: string) => `safe_diner_seen_flag_alerts_${uid}`;

type SeenMap = Record<string, Pick<FlagAlertDelivery, 'inspectionDate' | 'flagKinds'>>;

function readSeen(uid: string): SeenMap {
  try {
    const raw = localStorage.getItem(seenKey(uid));
    return raw ? (JSON.parse(raw) as SeenMap) : {};
  } catch {
    return {};
  }
}

function writeSeen(uid: string, seen: SeenMap) {
  try {
    localStorage.setItem(seenKey(uid), JSON.stringify(seen));
  } catch {
    // Ignore storage quota errors.
  }
}

function showBrowserNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((reg) => reg.showNotification(title, { body, icon: '/pwa-192x192.png' }))
      .catch(() => {
        try {
          new Notification(title, { body, icon: '/pwa-192x192.png' });
        } catch {
          // Ignore browsers that disallow Notification constructor.
        }
      });
    return;
  }
  try {
    new Notification(title, { body, icon: '/pwa-192x192.png' });
  } catch {
    // Ignore.
  }
}

export function useFlagNotifications(
  user: AppUser | null,
  restaurants: Restaurant[],
  establishments: Record<string, InspectedEstablishment>,
  asOf: Date,
  inspectionsLoading: boolean,
) {
  const browserSupported = typeof window !== 'undefined' && 'Notification' in window;
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    browserSupported ? Notification.permission : 'denied',
  );
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(BROWSER_ALERTS_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleBrowserAlerts = useCallback(async () => {
    if (!browserSupported) return;
    if (browserAlertsEnabled) {
      setBrowserAlertsEnabled(false);
      localStorage.removeItem(BROWSER_ALERTS_KEY);
      return;
    }
    const result = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') {
      setBrowserAlertsEnabled(true);
      localStorage.setItem(BROWSER_ALERTS_KEY, '1');
      toast.success('Browser alerts enabled');
    } else {
      setBrowserAlertsEnabled(false);
      localStorage.removeItem(BROWSER_ALERTS_KEY);
      toast.warning('Browser notifications were blocked');
    }
  }, [browserSupported, browserAlertsEnabled]);

  useEffect(() => {
    if (!user || inspectionsLoading || restaurants.length === 0) return;
    const seen = readSeen(user.uid);
    const alerts = findNewFlagAlerts(restaurants, establishments, seen, asOf);
    if (alerts.length === 0) return;

    const { title, body } = formatFlagAlertNotification(alerts);
    toast.warning(`${title} — ${body}`);
    if (browserAlertsEnabled) showBrowserNotification(title, body);

    const next: SeenMap = { ...seen };
    for (const alert of alerts) {
      const prev = next[alert.establishmentId];
      const existingKinds = prev && prev.inspectionDate === alert.inspectionDate ? prev.flagKinds : [];
      next[alert.establishmentId] = {
        inspectionDate: alert.inspectionDate,
        flagKinds: [...new Set([...existingKinds, ...alert.flags.map((f) => f.kind)])],
      };
    }
    writeSeen(user.uid, next);
  }, [user, inspectionsLoading, restaurants, establishments, asOf, browserAlertsEnabled]);

  return { browserSupported, permission, browserAlertsEnabled, toggleBrowserAlerts };
}
