import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { db } from '../firebase';
import { DEFAULT_PREFERENCES, ratingDocId, userRatings, type PreferencesDraft } from '../restaurants';
import type { AppUser, DiningPreferences, Restaurant, RestaurantRating } from '../../types';

export type RestaurantDraft = Omit<Restaurant, 'userId' | 'createdAt' | 'updatedAt'> & { createdAt?: string };

const UPDATE_EVENT = 'safeDinerUpdated';
const restaurantsKey = (uid: string) => `safe_diner_restaurants_${uid}`;
const preferencesKey = (uid: string) => `safe_diner_preferences_${uid}`;

// Firestore rejects undefined; also drop empty strings so rules stay strict.
function compact<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined && v !== null && v !== '' && !Number.isNaN(v)),
  ) as T;
}

/** The restaurant was saved, but its shared rating couldn't be updated. */
export class RatingSyncError extends Error {}

/**
 * Mirrors the diner's personal ratings for the given county records into the
 * shared ratings collection, based on their full list of saved restaurants.
 */
async function syncRatings(firestore: Firestore, uid: string, ids: (string | undefined)[], restaurants: Restaurant[]) {
  const affected = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (affected.length === 0) return;
  const desired = userRatings(restaurants);
  const now = new Date().toISOString();
  const batch = writeBatch(firestore);
  for (const establishmentId of affected) {
    const ref = doc(firestore, 'ratings', ratingDocId(establishmentId, uid));
    const rating = desired[establishmentId];
    if (rating) {
      const record: RestaurantRating = { establishmentId, userId: uid, rating, updatedAt: now };
      batch.set(ref, record);
    } else {
      batch.delete(ref);
    }
  }
  try {
    await batch.commit();
  } catch (error: any) {
    throw new RatingSyncError(error?.message ?? String(error));
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Saved restaurants and dining preferences: Firestore, or localStorage in demo mode. */
export function useRestaurants(user: AppUser | null) {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [preferences, setPreferences] = useState<PreferencesDraft>(DEFAULT_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const firestore = user && !user.isDemo ? db : null;
  const restaurantsRef = useRef(restaurants);
  restaurantsRef.current = restaurants;

  useEffect(() => {
    if (!user) {
      setRestaurants([]);
      setPreferences(DEFAULT_PREFERENCES);
      setLoading(false);
      return;
    }

    if (!firestore) {
      const load = () => {
        setRestaurants(readJson<Restaurant[]>(restaurantsKey(user.uid), []));
        setPreferences({ ...DEFAULT_PREFERENCES, ...readJson(preferencesKey(user.uid), {}) });
        setLoading(false);
      };
      load();
      window.addEventListener('storage', load);
      window.addEventListener(UPDATE_EVENT, load);
      return () => {
        window.removeEventListener('storage', load);
        window.removeEventListener(UPDATE_EVENT, load);
      };
    }

    const unsubRestaurants = onSnapshot(
      query(collection(firestore, 'restaurants'), where('userId', '==', user.uid)),
      (snap) => {
        setRestaurants(snap.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id })));
        setLoading(false);
      },
      () => setLoading(false),
    );
    const unsubPreferences = onSnapshot(doc(firestore, 'diningPreferences', user.uid), (snap) => {
      const { userId: _u, updatedAt: _t, ...rest } = (snap.data() ?? {}) as Partial<DiningPreferences>;
      setPreferences({ ...DEFAULT_PREFERENCES, ...rest });
    });
    return () => {
      unsubRestaurants();
      unsubPreferences();
    };
  }, [user, firestore]);

  const saveRestaurant = useCallback(
    async (draft: RestaurantDraft) => {
      if (!user) return;
      const now = new Date().toISOString();
      const { id, ...fields } = draft;
      const record = compact<Restaurant>({
        ...fields,
        name: fields.name.trim(),
        address: fields.address?.trim(),
        notes: fields.notes?.trim(),
        userId: user.uid,
        createdAt: draft.createdAt ?? now,
        updatedAt: now,
      });

      if (!firestore) {
        const list = readJson<Restaurant[]>(restaurantsKey(user.uid), []);
        const saved = { ...record, id: id ?? crypto.randomUUID() };
        const next = id ? list.map((r) => (r.id === id ? saved : r)) : [...list, saved];
        localStorage.setItem(restaurantsKey(user.uid), JSON.stringify(next));
        window.dispatchEvent(new Event(UPDATE_EVENT));
      } else {
        const current = restaurantsRef.current;
        const previous = id ? current.find((r) => r.id === id) : undefined;
        let savedId = id;
        if (id) await setDoc(doc(firestore, 'restaurants', id), record);
        else savedId = (await addDoc(collection(firestore, 'restaurants'), record)).id;
        const saved = { ...record, id: savedId };
        const next = id ? current.map((r) => (r.id === id ? saved : r)) : [...current, saved];
        await syncRatings(firestore, user.uid, [previous?.establishmentId, record.establishmentId], next);
      }
    },
    [user, firestore],
  );

  const deleteRestaurant = useCallback(
    async (id: string) => {
      if (!user) return;
      if (!firestore) {
        const list = readJson<Restaurant[]>(restaurantsKey(user.uid), []);
        localStorage.setItem(restaurantsKey(user.uid), JSON.stringify(list.filter((r) => r.id !== id)));
        window.dispatchEvent(new Event(UPDATE_EVENT));
      } else {
        const current = restaurantsRef.current;
        const removed = current.find((r) => r.id === id);
        await deleteDoc(doc(firestore, 'restaurants', id));
        await syncRatings(firestore, user.uid, [removed?.establishmentId], current.filter((r) => r.id !== id));
      }
    },
    [user, firestore],
  );

  const savePreferences = useCallback(
    async (draft: PreferencesDraft) => {
      if (!user) return;
      const cleaned = compact<PreferencesDraft>({
        ...draft,
        alertEmail: draft.alertEmail?.trim(),
        flagAlertsEnabled: draft.flagAlertsEnabled ?? true,
      });
      if (!firestore) {
        localStorage.setItem(preferencesKey(user.uid), JSON.stringify(cleaned));
        window.dispatchEvent(new Event(UPDATE_EVENT));
      } else {
        const record: DiningPreferences = { ...cleaned, userId: user.uid, updatedAt: new Date().toISOString() };
        await setDoc(doc(firestore, 'diningPreferences', user.uid), record);
      }
    },
    [user, firestore],
  );

  return { restaurants, preferences, loading, saveRestaurant, deleteRestaurant, savePreferences };
}
