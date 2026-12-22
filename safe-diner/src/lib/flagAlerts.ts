import {
  formatInspectionDate,
  hasNewConcern,
  healthScore,
  inspectionFlags,
  type InspectionFlag,
} from './restaurants';
import type { InspectedEstablishment, InspectionViolation, Restaurant } from '../types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_VIOLATIONS_IN_EMAIL = 5;

export interface FlagAlertRecord {
  restaurantName: string;
  establishmentId: string;
  establishmentUrl: string;
  inspectionDate: string;
  inspectionResult: string;
  healthScore: number | null;
  flags: InspectionFlag[];
  violations: InspectionViolation[];
}

export interface FlagAlertDelivery {
  userId: string;
  establishmentId: string;
  inspectionDate: string;
  flagKinds: string[];
  sentAt: string;
}

export const deliveryDocId = (userId: string, establishmentId: string) => `${userId}_${establishmentId}`;

export function isValidAlertEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_RE.test(trimmed);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Returns newly flagged saved restaurants that have not yet been reported in
 * `previousDeliveries` for the same inspection date and flag kinds.
 */
export function findNewFlagAlerts(
  restaurants: Restaurant[],
  establishments: Record<string, InspectedEstablishment>,
  previousDeliveries: Record<string, Pick<FlagAlertDelivery, 'inspectionDate' | 'flagKinds'>>,
  asOf: Date,
): FlagAlertRecord[] {
  const seen = new Set<string>();
  const alerts: FlagAlertRecord[] = [];

  for (const restaurant of restaurants) {
    const establishmentId = restaurant.establishmentId;
    if (!establishmentId || seen.has(establishmentId)) continue;
    seen.add(establishmentId);

    const establishment = establishments[establishmentId];
    if (!establishment?.inspections?.length) continue;

    const flags = inspectionFlags(establishment, asOf);
    const concerning = flags.filter((f) => f.severity !== 'info');
    if (concerning.length === 0) continue;

    const hasTrigger = hasNewConcern(flags) || concerning.some((f) => f.kind === 'closed');
    if (!hasTrigger) continue;

    const latest = [...establishment.inspections].sort((a, b) => b.date.localeCompare(a.date))[0];
    const previous = previousDeliveries[establishmentId];
    if (
      previous &&
      previous.inspectionDate === latest.date &&
      concerning.every((f) => previous.flagKinds.includes(f.kind))
    ) {
      continue;
    }

    alerts.push({
      restaurantName: restaurant.name,
      establishmentId,
      establishmentUrl: establishment.url,
      inspectionDate: latest.date,
      inspectionResult: latest.result,
      healthScore: healthScore(establishment),
      flags: concerning,
      violations: latest.violations,
    });
  }

  return alerts.sort(
    (a, b) => b.inspectionDate.localeCompare(a.inspectionDate) || a.restaurantName.localeCompare(b.restaurantName),
  );
}

/** Short title and body for browser/PWA notifications and webhooks. */
export function formatFlagAlertNotification(alerts: FlagAlertRecord[]): { title: string; body: string } {
  if (alerts.length === 1) {
    const alert = alerts[0];
    const summary = alert.flags.map((f) => f.label).join(', ');
    return {
      title: `Safe Diner alert: ${alert.restaurantName}`,
      body: `${summary} (${formatInspectionDate(alert.inspectionDate)}).`,
    };
  }
  const names = alerts.slice(0, 3).map((a) => a.restaurantName).join(', ');
  const extra = alerts.length > 3 ? ` +${alerts.length - 3} more` : '';
  return {
    title: `Safe Diner: ${alerts.length} saved restaurants flagged`,
    body: `New county inspection concerns for ${names}${extra}.`,
  };
}

/** Email subject, plain text, and escaped HTML for newly flagged saved restaurants. */
export function formatFlagAlertEmail(
  alerts: FlagAlertRecord[],
  appUrl?: string,
): { subject: string; text: string; html: string } {
  const subject =
    alerts.length === 1
      ? `Safe Diner alert: ${alerts[0].restaurantName} was flagged`
      : `Safe Diner alert: ${alerts.length} saved restaurants were flagged`;

  const textLines: string[] = [
    alerts.length === 1
      ? 'A restaurant you saved in Safe Diner has a new concerning inspection flag:'
      : `${alerts.length} restaurants you saved in Safe Diner have new concerning inspection flags:`,
    '',
  ];

  const htmlSections: string[] = [];

  for (const alert of alerts) {
    const dateLabel = formatInspectionDate(alert.inspectionDate);
    const flagSummary = alert.flags.map((f) => f.label).join(' · ');
    const scoreLabel = alert.healthScore === null ? 'No score' : `${alert.healthScore}`;
    const shownViolations = [...alert.violations]
      .sort((a, b) => Number(b.priority) - Number(a.priority))
      .slice(0, MAX_VIOLATIONS_IN_EMAIL);

    textLines.push(`${alert.restaurantName} (Health score: ${scoreLabel})`);
    textLines.push(`Flags: ${flagSummary}`);
    textLines.push(`Inspection: ${dateLabel} — ${alert.inspectionResult}`);
    if (shownViolations.length > 0) {
      textLines.push('Violations:');
      for (const v of shownViolations) {
        textLines.push(`  - [${v.priority ? 'Priority' : 'Nonpriority'}] ${v.text}`);
      }
      if (alert.violations.length > shownViolations.length) {
        textLines.push(`  - ...and ${alert.violations.length - shownViolations.length} more on the county record.`);
      }
    }
    textLines.push(`County record: ${alert.establishmentUrl}`);
    textLines.push('');

    const violationsHtml =
      shownViolations.length === 0
        ? ''
        : `<ul style="margin:8px 0 0;padding-left:18px;color:#52525b;font-size:13px;">${shownViolations
            .map(
              (v) =>
                `<li style="margin-bottom:4px;"><strong>${v.priority ? 'Priority' : 'Nonpriority'}:</strong> ${escapeHtml(v.text)}</li>`,
            )
            .join('')}${
            alert.violations.length > shownViolations.length
              ? `<li style="color:#71717a;">…and ${alert.violations.length - shownViolations.length} more on the county record.</li>`
              : ''
          }</ul>`;

    htmlSections.push(`
      <div style="border:1px solid #e4e4e7;border-radius:12px;padding:16px;margin-bottom:12px;background:#ffffff;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;">
          <h2 style="margin:0;font-size:16px;color:#09090b;">${escapeHtml(alert.restaurantName)}</h2>
          <span style="font-size:13px;color:#52525b;">Health: ${escapeHtml(scoreLabel)}</span>
        </div>
        <p style="margin:6px 0 0;font-size:13px;font-weight:600;color:#b91c1c;">${escapeHtml(flagSummary)}</p>
        <p style="margin:4px 0 0;font-size:13px;color:#52525b;">${escapeHtml(dateLabel)} · ${escapeHtml(alert.inspectionResult)}</p>
        ${violationsHtml}
        <p style="margin:10px 0 0;font-size:13px;">
          <a href="${escapeHtml(alert.establishmentUrl)}" style="color:#09090b;text-decoration:underline;">View county record</a>
        </p>
      </div>
    `);
  }

  if (appUrl) {
    textLines.push(`Open Safe Diner: ${appUrl}`);
    textLines.push('');
  }
  textLines.push('Health scores are Safe Diner\'s own calculation from recent inspections, not an official county rating.');
  textLines.push('You can turn off or change flag alert emails in Safe Diner under Preferences.');

  const appLinkHtml = appUrl
    ? `<p style="margin:16px 0 0;"><a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#09090b;color:#fafafa;text-decoration:none;font-size:14px;font-weight:500;">Open Safe Diner</a></p>`
    : '';

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px 16px;color:#09090b;">
      <h1 style="margin:0 0 8px;font-size:20px;font-weight:600;">Safe Diner Inspection Alert</h1>
      <p style="margin:0 0 16px;font-size:14px;color:#52525b;">
        ${
          alerts.length === 1
            ? 'A restaurant you saved has a new concerning inspection flag.'
            : `${escapeHtml(String(alerts.length))} restaurants you saved have new concerning inspection flags.`
        }
      </p>
      ${htmlSections.join('')}
      ${appLinkHtml}
      <p style="margin:20px 0 0;font-size:12px;color:#71717a;line-height:1.5;">
        Health scores are Safe Diner's own calculation from recent inspections, not an official county rating.
        Manage email alerts anytime in Safe Diner under Preferences.
      </p>
    </div>
  `.trim();

  return { subject, text: textLines.join('\n'), html };
}
