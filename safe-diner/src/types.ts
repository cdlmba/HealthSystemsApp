// ── County inspection data ──────────────────────────────────────────────────────────

export interface InspectionViolation {
  priority: boolean;
  text: string;
}

export interface InspectionRecord {
  date: string; // county local time, "yyyy-MM-ddTHH:mm:ss"
  type: string; // e.g. "Routine Inspection", "Re-Inspection"
  result: string; // e.g. "Active", "Permitted with Reinspection"
  priorityViolations: number;
  nonpriorityViolations: number;
  violations: InspectionViolation[];
  notes?: string;
}

/** Firestore: establishments/{id}. Written only by the scheduled import. */
export interface InspectedEstablishment {
  id: string; // county establishment ID (the `est` query param)
  name: string;
  nameLower: string; // for prefix search
  address: string;
  url: string;
  inspections: InspectionRecord[]; // newest first
  latestInspectionAt: string | null;
  likelyRestaurant: boolean;
  lastSeenInFeedAt?: string; // ISO
  updatedAt: string; // ISO
}

/** Firestore: inspectionSync/status */
export interface InspectionSyncStatus {
  source: string;
  county: string;
  updatedAt: string; // ISO
  feedReports: number;
  synced: number;
  // Set when the run re-synced every known establishment: after a gap longer
  // than the feed's 7-day window, or because the run asked for it.
  fullRefresh?: 'gap' | 'requested';
}

/** Local JSON snapshot used by demo mode. */
export interface InspectionSnapshot {
  status: InspectionSyncStatus;
  establishments: Record<string, InspectedEstablishment>;
}

// ── Diner data ────────────────────────────────────────────────────────────────────

export type PriceLevel = 1 | 2 | 3 | 4;

/** Firestore: restaurants/{id} */
export interface Restaurant {
  id?: string;
  userId: string;
  name: string;
  establishmentId?: string; // links to InspectedEstablishment.id
  address?: string; // used for maps when not linked to a county record
  cuisine: string;
  priceLevel: PriceLevel;
  dietaryOptions: string[];
  personalRating?: number; // 1-5
  notes?: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

/**
 * Firestore: ratings/{establishmentId}_{userId}. One shared rating per diner per
 * county record, mirrored from Restaurant.personalRating so diners can see averages.
 */
export interface RestaurantRating {
  establishmentId: string;
  userId: string;
  rating: number; // 1-5
  updatedAt: string; // ISO
}

/** Firestore: diningPreferences/{userId} */
export interface DiningPreferences {
  userId: string;
  favoriteCuisines: string[];
  maxPriceLevel: PriceLevel;
  dietaryNeeds: string[];
  minHealthScore: number; // 0-100
  flagAlertsEnabled?: boolean;
  alertEmail?: string;
  updatedAt: string; // ISO
}

export interface AppUser {
  uid: string;
  displayName?: string | null;
  email?: string | null;
  isDemo: boolean;
}
