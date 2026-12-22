import {
  deliveryDocId,
  findNewFlagAlerts,
  formatFlagAlertEmail,
  formatFlagAlertNotification,
  isValidAlertEmail,
  type FlagAlertDelivery,
  type FlagAlertRecord,
} from '../src/lib/flagAlerts';
import type { DiningPreferences, InspectedEstablishment, Restaurant } from '../src/types';

export interface NotificationStore {
  listRestaurants(): Promise<Restaurant[]>;
  getPreferences(userId: string): Promise<DiningPreferences | undefined>;
  getUserEmail(userId: string): Promise<string | undefined>;
  getEstablishments(ids: string[]): Promise<Record<string, InspectedEstablishment>>;
  getDeliveries(userId: string): Promise<Record<string, Pick<FlagAlertDelivery, 'inspectionDate' | 'flagKinds'>>>;
  recordDelivery(delivery: FlagAlertDelivery): Promise<void>;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface WebhookPayload {
  event: 'safe_diner.flag_alert';
  userId: string;
  email?: string;
  title: string;
  body: string;
  alerts: FlagAlertRecord[];
  sentAt: string;
}

export interface DeliveryOptions {
  asOf: Date;
  appUrl?: string;
  sendEmail?: (message: EmailMessage) => Promise<void>;
  sendWebhook?: (payload: WebhookPayload) => Promise<void>;
  warn?: (message: string) => void;
}

export interface DeliverySummary {
  usersChecked: number;
  usersNotified: number;
  alertsSent: number;
  failures: number;
}

export async function deliverFlagAlerts(
  store: NotificationStore,
  options: DeliveryOptions,
): Promise<DeliverySummary> {
  const warn = options.warn ?? ((msg: string) => console.log(`::warning title=Flag alert delivery::${msg}`));
  const restaurants = await store.listRestaurants();
  const byUser = new Map<string, Restaurant[]>();
  for (const r of restaurants) {
    if (!r.userId || !r.establishmentId) continue;
    const list = byUser.get(r.userId) ?? [];
    list.push(r);
    byUser.set(r.userId, list);
  }

  const allLinkedIds = [...new Set(restaurants.map((r) => r.establishmentId).filter((id): id is string => Boolean(id)))];
  const establishments = allLinkedIds.length > 0 ? await store.getEstablishments(allLinkedIds) : {};

  let usersNotified = 0;
  let alertsSent = 0;
  let failures = 0;
  const sentAt = options.asOf.toISOString();

  for (const [userId, userRestaurants] of byUser.entries()) {
    try {
      const prefs = await store.getPreferences(userId);
      if (prefs?.flagAlertsEnabled === false) continue;

      const previous = await store.getDeliveries(userId);
      const alerts = findNewFlagAlerts(userRestaurants, establishments, previous, options.asOf);
      if (alerts.length === 0) continue;

      if (!options.sendEmail && !options.sendWebhook) {
        warn('No alert delivery channel configured (set SAFE_DINER_RESEND_API_KEY + SAFE_DINER_ALERT_FROM_EMAIL or SAFE_DINER_ALERT_WEBHOOK_URL).');
        break;
      }

      const preferredEmail = prefs?.alertEmail?.trim();
      const email =
        preferredEmail && isValidAlertEmail(preferredEmail)
          ? preferredEmail
          : await store.getUserEmail(userId).catch(() => undefined);

      let delivered = false;
      if (options.sendEmail && email && isValidAlertEmail(email)) {
        const message = formatFlagAlertEmail(alerts, options.appUrl);
        await options.sendEmail({ to: email, ...message });
        delivered = true;
      }
      if (options.sendWebhook) {
        const notification = formatFlagAlertNotification(alerts);
        await options.sendWebhook({
          event: 'safe_diner.flag_alert',
          userId,
          ...(email ? { email } : {}),
          title: notification.title,
          body: notification.body,
          alerts,
          sentAt,
        });
        delivered = true;
      }

      if (!delivered) continue;

      for (const alert of alerts) {
        const prev = previous[alert.establishmentId];
        const existingKinds = prev && prev.inspectionDate === alert.inspectionDate ? prev.flagKinds : [];
        const flagKinds = [...new Set([...existingKinds, ...alert.flags.map((f) => f.kind)])];
        await store.recordDelivery({
          userId,
          establishmentId: alert.establishmentId,
          inspectionDate: alert.inspectionDate,
          flagKinds,
          sentAt,
        });
      }

      usersNotified++;
      alertsSent += alerts.length;
    } catch (error) {
      failures++;
      warn(`Failed delivering flag alerts for user ${userId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return { usersChecked: byUser.size, usersNotified, alertsSent, failures };
}

function createResendSender(apiKey: string, from: string) {
  return async (message: EmailMessage) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });
    if (!res.ok) {
      throw new Error(`Resend HTTP ${res.status}: ${await res.text().catch(() => res.statusText)}`);
    }
  };
}

function createWebhookSender(webhookUrl: string) {
  return async (payload: WebhookPayload) => {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Webhook HTTP ${res.status}: ${await res.text().catch(() => res.statusText)}`);
    }
  };
}

export async function notifyFlaggedRestaurantsFromFirestore(
  db: FirebaseFirestore.Firestore,
  auth: { getUser(uid: string): Promise<{ email?: string }> },
  asOf: Date,
): Promise<DeliverySummary> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.ALERT_EMAIL_FROM?.trim();
  const webhookUrl = process.env.FLAG_ALERT_WEBHOOK_URL?.trim();
  const appUrl = process.env.SAFE_DINER_APP_URL?.trim() || undefined;

  const store: NotificationStore = {
    listRestaurants: async () => {
      const snap = await db.collection('restaurants').get();
      return snap.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id }));
    },
    getPreferences: async (userId) => {
      const snap = await db.collection('diningPreferences').doc(userId).get();
      return snap.exists ? (snap.data() as DiningPreferences) : undefined;
    },
    getUserEmail: async (userId) => {
      const user = await auth.getUser(userId);
      return user.email;
    },
    getEstablishments: async (ids) => {
      const out: Record<string, InspectedEstablishment> = {};
      for (const id of ids) {
        const snap = await db.collection('establishments').doc(id).get();
        if (snap.exists) out[id] = snap.data() as InspectedEstablishment;
      }
      return out;
    },
    getDeliveries: async (userId) => {
      const snap = await db.collection('flagAlertDeliveries').where('userId', '==', userId).get();
      const out: Record<string, Pick<FlagAlertDelivery, 'inspectionDate' | 'flagKinds'>> = {};
      for (const d of snap.docs) {
        const data = d.data() as FlagAlertDelivery;
        out[data.establishmentId] = { inspectionDate: data.inspectionDate, flagKinds: data.flagKinds };
      }
      return out;
    },
    recordDelivery: async (delivery) => {
      await db
        .collection('flagAlertDeliveries')
        .doc(deliveryDocId(delivery.userId, delivery.establishmentId))
        .set(delivery);
    },
  };

  return deliverFlagAlerts(store, {
    asOf,
    appUrl,
    sendEmail: resendKey && fromEmail ? createResendSender(resendKey, fromEmail) : undefined,
    sendWebhook: webhookUrl ? createWebhookSender(webhookUrl) : undefined,
  });
}
