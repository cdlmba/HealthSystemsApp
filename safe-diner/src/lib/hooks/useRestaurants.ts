import { useCallback, useEffect, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DEFAULT_PREFERENCES, type PreferencesDraft } from '../restaurants';
import type { AppUser, DiningPreferences, Restaurant } from '../../types';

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
      } else if (id) {
        await setDoc(doc(firestore, 'restaurants', id), record);
      } else {
        await addDoc(collection(firestore, 'restaurants'), record);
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
        await deleteDoc(doc(firestore, 'restaurants', id));
      }
    },
    [user, firestore],
  );

  const savePreferences = useCallback(
    async (draft: PreferencesDraft) => {
      if (!user) return;
      if (!firestore) {
        localStorage.setItem(preferencesKey(user.uid), JSON.stringify(draft));
        window.dispatchEvent(new Event(UPDATE_EVENT));
      } else {
        const record: DiningPreferences = { ...draft, userId: user.uid, updatedAt: new Date().toISOString() };
        await setDoc(doc(firestore, 'diningPreferences', user.uid), record);
      }
    },
    [user, firestore],
  );

  return { restaurants, preferences, loading, saveRestaurant, deleteRestaurant, savePreferences };
}
