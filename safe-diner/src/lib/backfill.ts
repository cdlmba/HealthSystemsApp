// The county RSS feed only lists the last 7 days of inspections. A saved
// restaurant whose last report is older than that never appears in the feed,
// so its history has to be loaded from the establishment page when it is linked.

const COUNTY_ID = /^\d{1,12}$/;

export function isCountyId(id: string | undefined | null): id is string {
  return Boolean(id && COUNTY_ID.test(id));
}

/** True when we do not yet have any inspections for this county record. */
export function needsHistoryBackfill(
  establishment: { inspections?: unknown[] } | undefined,
): boolean {
  return !establishment?.inspections?.length;
}

export function uniqueCountyIds(ids: Iterable<string | undefined | null>): string[] {
  return [...new Set([...ids].filter(isCountyId))];
}

/** Linked county records that still have no stored inspection history. */
export function linkedIdsMissingHistory(
  linkedIds: Iterable<string | undefined | null>,
  establishments: Record<string, { inspections?: unknown[] } | undefined>,
): string[] {
  return uniqueCountyIds(linkedIds).filter((id) => needsHistoryBackfill(establishments[id]));
}
