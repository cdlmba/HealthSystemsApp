import { formatAverage, type RatingSummary } from '../lib/restaurants';

/** Compact "You ★ 4 · Avg ★ 4.3 (6)" text for list rows. */
export function ratingText(personal: number | undefined, summary: RatingSummary | undefined): string {
  const parts: string[] = [];
  if (personal) parts.push(`You ★ ${personal}`);
  if (summary) parts.push(`Avg ★ ${formatAverage(summary.average)} (${summary.count})`);
  return parts.join(' · ');
}

/** Sentence describing the diner average, for detail views and the edit form. */
export function averageText(linked: boolean, summary: RatingSummary | undefined): string {
  if (!linked) return 'Link a county record to share your rating and see the average from other diners.';
  if (!summary) return 'No diners have rated this place yet.';
  const diners = `${summary.count} diner${summary.count === 1 ? '' : 's'}`;
  return `Diners average ★ ${formatAverage(summary.average)} from ${diners}.`;
}
