import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { summarizeRatings, userRatings, type RatingSummary } from '../restaurants';
import type { AppUser, Restaurant, RestaurantRating } from '../../types';

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Average diner rating for each county record linked to a saved restaurant.
 * With Firebase it reads everyone's shared ratings; in demo mode the only
 * diner is you, so it averages your own ratings.
 */
export function useRatings(user: AppUser | null, restaurants: Restaurant[]): Record<string, RatingSummary> {
  const firestore = user && !user.isDemo ? db : null;
  const linkedKey = [...new Set(restaurants.map((r) => r.establishmentId).filter(Boolean))].sort().join(',');
  const [shared, setShared] = useState<RestaurantRating[]>([]);

  useEffect(() => {
    if (!firestore || !linkedKey) {
      setShared([]);
      return;
    }
    const groups = chunk(linkedKey.split(','), 30);
    const results: RestaurantRating[][] = groups.map(() => []);
    const unsubs = groups.map((ids, i) =>
      onSnapshot(
        query(collection(firestore, 'ratings'), where('establishmentId', 'in', ids)),
        (snap) => {
          results[i] = snap.docs.map((d) => d.data() as RestaurantRating);
          setShared(results.flat());
        },
        () => {},
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [firestore, linkedKey]);

  return useMemo(() => {
    if (firestore) return summarizeRatings(shared);
    const own = userRatings(restaurants);
    return summarizeRatings(Object.entries(own).map(([establishmentId, rating]) => ({ establishmentId, rating })));
  }, [firestore, shared, restaurants]);
}
