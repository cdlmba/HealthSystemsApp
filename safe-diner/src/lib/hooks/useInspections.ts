import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  documentId,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { linkedIdsMissingHistory, needsHistoryBackfill } from '../backfill';
import { db } from '../firebase';
import { isLikelyRestaurant } from '../inspectionParser';
import { weekCutoff } from '../restaurants';
import type { AppUser, InspectedEstablishment, InspectionSnapshot, InspectionSyncStatus } from '../../types';

const DEMO_URL = `${import.meta.env.BASE_URL}demo/springfield-inspections.json`;

// Re-check the stored guess so rule changes apply to records imported earlier.
const withRestaurantGuess = (e: InspectedEstablishment): InspectedEstablishment => ({
  ...e,
  likelyRestaurant: isLikelyRestaurant(e.name),
});

const SEARCH_RESULTS = 10;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * County inspection data. With Firebase it reads this week's reports, the
 * records linked to saved restaurants, and the sync status from Firestore;
 * in demo mode it reads a bundled snapshot.
 */
export function useInspections(user: AppUser | null, linkedIds: string[]) {
  const [status, setStatus] = useState<InspectionSyncStatus | null>(null);
  const [weekly, setWeekly] = useState<Record<string, InspectedEstablishment>>({});
  const [linked, setLinked] = useState<Record<string, InspectedEstablishment>>({});
  const [linkedReady, setLinkedReady] = useState(true);
  const [demo, setDemo] = useState<InspectionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const firestore = user && !user.isDemo ? db : null;
  const linkedKey = [...new Set(linkedIds)].sort().join(',');
  const requestedBackfill = useRef(new Set<string>());

  // Demo snapshot
  useEffect(() => {
    if (!user || firestore) return;
    let cancelled = false;
    fetch(DEMO_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<InspectionSnapshot>;
      })
      .then((snapshot) => {
        if (!cancelled) setDemo(snapshot);
      })
      .catch(() => {
        if (!cancelled) setError('County inspection data is unavailable right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, firestore]);

  // Firestore: sync status + this week's reports
  useEffect(() => {
    if (!firestore) return;
    const unsubStatus = onSnapshot(
      doc(firestore, 'inspectionSync', 'status'),
      (snap) => {
        const next = snap.exists() ? (snap.data() as InspectionSyncStatus) : null;
        setStatus(next);
        if (!next) setLoading(false);
      },
      () => setError('County inspection data is unavailable right now.'),
    );
    return unsubStatus;
  }, [firestore]);

  useEffect(() => {
    if (!firestore || !status) return;
    return onSnapshot(
      query(
        collection(firestore, 'establishments'),
        where('latestInspectionAt', '>=', weekCutoff(new Date(status.updatedAt))),
        orderBy('latestInspectionAt', 'desc'),
        limit(300),
      ),
      (snap) => {
        setWeekly(Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as InspectedEstablishment])));
        setLoading(false);
      },
      () => {
        setError('County inspection data is unavailable right now.');
        setLoading(false);
      },
    );
  }, [firestore, status]);

  // Firestore: records linked to saved restaurants
  useEffect(() => {
    if (!firestore || !linkedKey) {
      setLinked({});
      setLinkedReady(true);
      return;
    }
    setLinkedReady(false);
    const groups = chunk(linkedKey.split(','), 30);
    const results: Record<string, InspectedEstablishment>[] = groups.map(() => ({}));
    const seen = groups.map(() => false);
    let remaining = groups.length;
    const unsubs = groups.map((ids, i) =>
      onSnapshot(query(collection(firestore, 'establishments'), where(documentId(), 'in', ids)), (snap) => {
        results[i] = Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as InspectedEstablishment]));
        setLinked(Object.assign({}, ...results));
        if (!seen[i]) {
          seen[i] = true;
          remaining -= 1;
          if (remaining === 0) setLinkedReady(true);
        }
      }),
    );
    return () => unsubs.forEach((u) => u());
  }, [firestore, linkedKey]);

  const establishments = useMemo<Record<string, InspectedEstablishment>>(() => {
    const records = firestore ? { ...weekly, ...linked } : demo?.establishments ?? {};
    return Object.fromEntries(Object.entries(records).map(([id, e]) => [id, withRestaurantGuess(e)]));
  }, [firestore, weekly, linked, demo]);
  const syncStatus = firestore ? status : demo?.status ?? null;

  /** Prefix search over county records by name, leaving out non-restaurant permits. */
  const search = useCallback(
    async (text: string): Promise<InspectedEstablishment[]> => {
      const term = text.trim().toLowerCase();
      if (term.length < 2) return [];
      if (!firestore) {
        return Object.values(demo?.establishments ?? {})
          .filter((e) => e.nameLower.includes(term) && isLikelyRestaurant(e.name))
          .slice(0, SEARCH_RESULTS)
          .map(withRestaurantGuess);
      }
      const snap = await getDocs(
        query(
          collection(firestore, 'establishments'),
          where('nameLower', '>=', term),
          where('nameLower', '<=', `${term}\uf8ff`),
          // Over-fetch so filtered-out permits don't crowd out restaurants.
          limit(SEARCH_RESULTS * 3),
        ),
      );
      return snap.docs
        .map((d) => withRestaurantGuess(d.data() as InspectedEstablishment))
        .filter((e) => e.likelyRestaurant)
        .slice(0, SEARCH_RESULTS);
    },
    [firestore, demo],
  );

  /** Asks the next scheduled import to load a county record's full history. */
  const requestBackfill = useCallback(
    async (establishmentId: string) => {
      if (!firestore || !user || !needsHistoryBackfill(establishments[establishmentId])) return;
      await setDoc(doc(firestore, 'backfillRequests', establishmentId), {
        requestedBy: user.uid,
        requestedAt: new Date().toISOString(),
      });
    },
    [firestore, user, establishments],
  );

  // Saved restaurants whose last inspection is older than the 7-day feed never
  // land in Firestore until we ask for their history page. Request that as soon
  // as the linked records have loaded, including restaurants saved earlier.
  useEffect(() => {
    if (!firestore || !user || !linkedReady || !linkedKey) return;
    for (const id of linkedIdsMissingHistory(linkedKey.split(','), establishments)) {
      if (requestedBackfill.current.has(id)) continue;
      requestedBackfill.current.add(id);
      void requestBackfill(id).catch(() => {
        requestedBackfill.current.delete(id);
      });
    }
  }, [firestore, user, linkedReady, linkedKey, establishments, requestBackfill]);

  return { establishments, status: syncStatus, loading, error, search, requestBackfill };
}
