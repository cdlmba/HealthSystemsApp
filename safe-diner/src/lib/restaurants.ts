import type {
  DiningPreferences,
  InspectedEstablishment,
  InspectionRecord,
  PriceLevel,
  Restaurant,
  RestaurantRating,
} from '../types';

export const CUISINES = [
  'American', 'BBQ', 'Breakfast', 'Burgers', 'Cafe', 'Chinese', 'Indian', 'Italian',
  'Japanese', 'Mediterranean', 'Mexican', 'Pizza', 'Seafood', 'Steakhouse', 'Thai',
  'Vietnamese', 'Other',
];

export const DIETARY_OPTIONS = [
  'Vegetarian', 'Vegan', 'Gluten-free', 'Dairy-free', 'Nut-free', 'Halal', 'Kosher', 'Low-carb',
];

export const PRICE_LEVELS: PriceLevel[] = [1, 2, 3, 4];
export const priceLabel = (level: number) => '$'.repeat(level);

export type PreferencesDraft = Omit<DiningPreferences, 'userId' | 'updatedAt'>;

export const DEFAULT_PREFERENCES: PreferencesDraft = {
  favoriteCuisines: [],
  maxPriceLevel: 4,
  dietaryNeeds: [],
  minHealthScore: 70,
  flagAlertsEnabled: true,
};

export type FlagSeverity = 'info' | 'warning' | 'danger';
export interface InspectionFlag {
  kind: 'new-report' | 'closed' | 'priority' | 'reinspection' | 'repeat';
  label: string;
  severity: FlagSeverity;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const CLOSED_RE = /suspend|closed|revoke/i;
const REINSPECTION_RE = /reinspection/i;
const RECENT_WEIGHTS = [0.6, 0.25, 0.15];

const pad = (n: number) => String(n).padStart(2, '0');

/** Parses the county's local "yyyy-MM-ddTHH:mm:ss" timestamps. */
export function parseInspectionDate(value: string): Date {
  const [datePart, timePart = '00:00:00'] = value.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [h, mi, s] = timePart.split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, mi || 0, s || 0);
}

/** Formats a Date in the same local "yyyy-MM-ddTHH:mm:ss" shape for comparisons. */
export function toInspectionStamp(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function weekCutoff(asOf: Date): string {
  return toInspectionStamp(new Date(asOf.getTime() - 7 * DAY_MS));
}

export function isClosedResult(result: string) {
  return CLOSED_RE.test(result);
}

/** 0-100 for a single inspection: priority violations weigh 3× nonpriority. */
export function inspectionScore(inspection: InspectionRecord): number {
  if (isClosedResult(inspection.result)) return 0;
  let score = 100 - 12 * inspection.priorityViolations - 4 * inspection.nonpriorityViolations;
  if (REINSPECTION_RE.test(inspection.result)) score -= 10;
  return Math.max(0, Math.min(100, score));
}

function inspectionsNewestFirst(establishment?: Pick<InspectedEstablishment, 'inspections'>): InspectionRecord[] {
  return [...(establishment?.inspections ?? [])].sort((a, b) => b.date.localeCompare(a.date));
}

/** Recency-weighted score across the last three inspections, or null without data. */
export function healthScore(establishment?: Pick<InspectedEstablishment, 'inspections'>): number | null {
  const recent = inspectionsNewestFirst(establishment).slice(0, RECENT_WEIGHTS.length);
  if (recent.length === 0) return null;
  const weights = RECENT_WEIGHTS.slice(0, recent.length);
  const total = recent.reduce((sum, inspection, i) => sum + inspectionScore(inspection) * weights[i], 0);
  return Math.round(total / weights.reduce((a, b) => a + b, 0));
}

export function isReportThisWeek(inspection: InspectionRecord, asOf: Date) {
  const age = asOf.getTime() - parseInspectionDate(inspection.date).getTime();
  return age <= 7 * DAY_MS && age >= -DAY_MS;
}

/**
 * Weekly flags for a county record: a new report this week and any concerns in
 * it (priority, reinspection required, repeat violations), plus a suspended or
 * closed permit.
 */
export function inspectionFlags(
  establishment: Pick<InspectedEstablishment, 'inspections'> | undefined,
  asOf: Date,
): InspectionFlag[] {
  const latest = inspectionsNewestFirst(establishment)[0];
  if (!latest) return [];
  const flags: InspectionFlag[] = [];
  const isNew = isReportThisWeek(latest, asOf);
  if (isNew) {
    flags.push({ kind: 'new-report', label: 'New report this week', severity: 'info' });
  }
  // A suspended or closed permit stays flagged until a later report replaces it.
  if (isClosedResult(latest.result)) {
    flags.push({ kind: 'closed', label: latest.result, severity: 'danger' });
  }
  // Violation flags are weekly: older reports still count toward the health score.
  if (!isNew) return flags;
  if (latest.priorityViolations > 0) {
    const n = latest.priorityViolations;
    flags.push({ kind: 'priority', label: `${n} priority violation${n === 1 ? '' : 's'}`, severity: 'danger' });
  }
  if (REINSPECTION_RE.test(latest.result)) {
    flags.push({ kind: 'reinspection', label: 'Reinspection required', severity: 'warning' });
  }
  if (latest.violations.some((v) => /repeat/i.test(v.text))) {
    flags.push({ kind: 'repeat', label: 'Repeat violation', severity: 'warning' });
  }
  return flags;
}

/** True when this week's report raised a concern, as opposed to only being new. */
export function hasNewConcern(flags: InspectionFlag[]): boolean {
  return flags.some((f) => f.kind === 'new-report') && flags.some((f) => f.severity !== 'info');
}

export interface RankedRestaurant {
  restaurant: Restaurant;
  establishment?: InspectedEstablishment;
  health: number | null;
  score: number;
  recommended: boolean;
  reasons: string[];
  blockers: string[];
  flags: InspectionFlag[];
}

export function rankRestaurants(
  restaurants: Restaurant[],
  establishments: Record<string, InspectedEstablishment>,
  preferences: PreferencesDraft,
  asOf: Date,
): RankedRestaurant[] {
  return restaurants
    .map((restaurant): RankedRestaurant => {
      const establishment = restaurant.establishmentId ? establishments[restaurant.establishmentId] : undefined;
      const inspections = inspectionsNewestFirst(establishment);
      const health = healthScore(establishment);
      const reasons: string[] = [];
      const blockers: string[] = [];

      // Health & safety. A missing score cannot meet the diner's minimum.
      if (health === null) {
        blockers.push(
          restaurant.establishmentId
            ? 'No inspection history yet, so the health score cannot be checked'
            : 'Not linked to a county record, so there is no health score',
        );
      } else {
        reasons.push(`Health score ${health}`);
        if (health < preferences.minHealthScore) {
          blockers.push(`Health score below your minimum of ${preferences.minHealthScore}`);
        }
      }
      const latest = inspections[0];
      if (latest && isClosedResult(latest.result)) blockers.push(`Latest county result: ${latest.result}`);

      // Dietary needs are hard requirements
      const missing = preferences.dietaryNeeds.filter((need) => !restaurant.dietaryOptions.includes(need));
      if (missing.length > 0) blockers.push(`Doesn't offer ${missing.join(', ')}`);
      else if (preferences.dietaryNeeds.length > 0) reasons.push(`Fits ${preferences.dietaryNeeds.join(', ')}`);
      const dietaryPart = preferences.dietaryNeeds.length === 0
        ? 100
        : (100 * (preferences.dietaryNeeds.length - missing.length)) / preferences.dietaryNeeds.length;

      // Cuisine
      const favorite = preferences.favoriteCuisines.includes(restaurant.cuisine);
      const cuisinePart = preferences.favoriteCuisines.length === 0 ? 70 : favorite ? 100 : 40;
      if (favorite) reasons.push(`Favorite cuisine`);

      // Budget
      const overBudget = restaurant.priceLevel - preferences.maxPriceLevel;
      const budgetPart = overBudget <= 0 ? 100 : Math.max(0, 100 - 40 * overBudget);
      reasons.push(overBudget > 0 ? `Above your ${priceLabel(preferences.maxPriceLevel)} budget` : 'Within budget');

      // Personal rating
      const rating = restaurant.personalRating;
      const ratingPart = rating ? ((rating - 1) / 4) * 100 : 50;
      if (rating && rating >= 4) reasons.push(`You rated it ${rating}/5`);

      const score = Math.round(
        0.45 * (health ?? 60) + 0.15 * cuisinePart + 0.15 * budgetPart + 0.15 * dietaryPart + 0.1 * ratingPart,
      );

      return {
        restaurant,
        establishment,
        health,
        score,
        recommended: blockers.length === 0,
        reasons,
        blockers,
        flags: inspectionFlags(establishment, asOf),
      };
    })
    .sort((a, b) => Number(b.recommended) - Number(a.recommended) || b.score - a.score);
}

/** Establishments whose latest report landed within the past week, newest first. */
export function reportsThisWeek(establishments: InspectedEstablishment[], asOf: Date): InspectedEstablishment[] {
  return establishments
    .filter((e) => e.inspections[0] && isReportThisWeek(e.inspections[0], asOf))
    .sort((a, b) => b.inspections[0].date.localeCompare(a.inspections[0].date));
}

// ── Ratings ─────────────────────────────────────────────────────────────────────────

export interface RatingSummary {
  average: number; // 1-5
  count: number;
}

export const ratingDocId = (establishmentId: string, userId: string) => `${establishmentId}_${userId}`;

export const formatAverage = (average: number) => average.toFixed(1);

const isValidRating = (rating: unknown): rating is number =>
  typeof rating === 'number' && Number.isInteger(rating) && rating >= 1 && rating <= 5;

/**
 * A diner's shared rating for each linked county record. If several saved
 * restaurants point at the same record, the most recently updated rating wins.
 */
export function userRatings(restaurants: Restaurant[]): Record<string, number> {
  const latest: Record<string, Restaurant> = {};
  for (const r of restaurants) {
    if (!r.establishmentId || !isValidRating(r.personalRating)) continue;
    const current = latest[r.establishmentId];
    if (!current || r.updatedAt > current.updatedAt) latest[r.establishmentId] = r;
  }
  return Object.fromEntries(Object.entries(latest).map(([id, r]) => [id, r.personalRating!]));
}

/** Average rating and number of diners per county record. */
export function summarizeRatings(
  ratings: Pick<RestaurantRating, 'establishmentId' | 'rating'>[],
): Record<string, RatingSummary> {
  const totals: Record<string, { sum: number; count: number }> = {};
  for (const { establishmentId, rating } of ratings) {
    if (!establishmentId || !isValidRating(rating)) continue;
    const t = (totals[establishmentId] ??= { sum: 0, count: 0 });
    t.sum += rating;
    t.count += 1;
  }
  return Object.fromEntries(
    Object.entries(totals).map(([id, { sum, count }]) => [id, { average: sum / count, count }]),
  );
}

/** Extracts a county establishment ID from an ID or an EstInsp.aspx URL. */
export function parseEstablishmentId(input: string): string | null {
  const trimmed = input.trim();
  if (/^\d{1,12}$/.test(trimmed)) return trimmed;
  return trimmed.match(/[?&]est=(\d{1,12})/i)?.[1] ?? null;
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/(^|[\s\-&/(])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

export function formatInspectionDate(value: string): string {
  return parseInspectionDate(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
