import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { db } from '../firebase';
import { weekCutoff } from '../restaurants';
import type { AppUser, InspectedEstablishment, InspectionSnapshot, InspectionSyncStatus } from '../../types';

const DEMO_URL = `${import.meta.env.BASE_URL}demo/springfield-inspections.json`;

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
  const [demo, setDemo] = useState<InspectionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const firestore = user && !user.isDemo ? db : null;
  const linkedKey = [...new Set(linkedIds)].sort().join(',');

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
      return;
    }
    const groups = chunk(linkedKey.split(','), 30);
    const results: Record<string, InspectedEstablishment>[] = groups.map(() => ({}));
    const unsubs = groups.map((ids, i) =>
      onSnapshot(query(collection(firestore, 'establishments'), where(documentId(), 'in', ids)), (snap) => {
        results[i] = Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as InspectedEstablishment]));
        setLinked(Object.assign({}, ...results));
      }),
    );
    return () => unsubs.forEach((u) => u());
  }, [firestore, linkedKey]);

  const establishments = useMemo<Record<string, InspectedEstablishment>>(
    () => (firestore ? { ...weekly, ...linked } : demo?.establishments ?? {}),
    [firestore, weekly, linked, demo],
  );
  const syncStatus = firestore ? status : demo?.status ?? null;

  /** Prefix search over county records by name. */
  const search = useCallback(
    async (text: string): Promise<InspectedEstablishment[]> => {
      const term = text.trim().toLowerCase();
      if (term.length < 2) return [];
      if (!firestore) {
        return Object.values(demo?.establishments ?? {})
          .filter((e) => e.nameLower.includes(term))
          .slice(0, 10);
      }
      const snap = await getDocs(
        query(
          collection(firestore, 'establishments'),
          where('nameLower', '>=', term),
          where('nameLower', '<=', `${term}\uf8ff`),
          limit(10),
        ),
      );
      return snap.docs.map((d) => d.data() as InspectedEstablishment);
    },
    [firestore, demo],
  );

  /** Asks the next scheduled import to load a county record's full history. */
  const requestBackfill = useCallback(
    async (establishmentId: string) => {
      if (!firestore || !user || establishments[establishmentId]?.inspections.length) return;
      await setDoc(doc(firestore, 'backfillRequests', establishmentId), {
        requestedBy: user.uid,
        requestedAt: new Date().toISOString(),
      });
    },
    [firestore, user, establishments],
  );

  return { establishments, status: syncStatus, loading, error, search, requestBackfill };
}
