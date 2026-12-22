/**
 * Imports Springfield-Greene County food inspection reports into Firestore.
 *
 * - Reads the county RSS feed (a rolling 7 days of reports).
 * - Loads each establishment's full inspection history page.
 * - Also loads any establishments the app asked to backfill
 *   (backfillRequests/{id}), saved restaurants whose county records are
 *   missing history, or IDs that are passed as arguments.
 * - If the last successful sync is older than the feed's window, or --all is
 *   passed, re-syncs every known establishment so no inspection is missed.
 * - Writes establishments/{id} and inspectionSync/status.
 *
 * Credentials: FIREBASE_SERVICE_ACCOUNT (service account JSON) or
 * GOOGLE_APPLICATION_CREDENTIALS. Exits non-zero when the feed can't be read,
 * parses no reports, or most history pages fail, so the scheduled workflow
 * fails and opens an alert issue. Set IMPORT_ERROR_FILE to save the reason.
 *
 *   npm run inspections:sync                  # Firestore
 *   npm run inspections:sync -- 71291 59998   # plus backfill these IDs
 *   npm run inspections:sync -- --all         # re-sync every known establishment
 *   npm run inspections:demo                  # write the demo-mode JSON snapshot instead
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { needsHistoryBackfill, uniqueCountyIds } from '../src/lib/backfill';
import { feedProblem, historyProblem } from '../src/lib/importHealth';
import {
  COUNTY_FEED_URL,
  establishmentUrl,
  isLikelyRestaurant,
  mergeInspections,
  parseEstablishmentIds,
  parseFeed,
  parseHistoryPage,
  type FeedItem,
  type ParsedEstablishment,
} from '../src/lib/inspectionParser';
import { daysSince, FEED_WINDOW_DAYS, hasCoverageGap } from '../src/lib/syncCoverage';
import type { InspectedEstablishment, InspectionSnapshot, InspectionSyncStatus } from '../src/types';

const COUNTY = 'Springfield-Greene County, MO';
const MAX_INSPECTIONS_PER_ESTABLISHMENT = 8;
const MAX_BACKFILL_PER_RUN = 200;
const REQUEST_DELAY_MS = 250;
const USER_AGENT = 'Safe Diner (scheduled county inspection import)';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.text();
}

interface Store {
  lastStatus(): Promise<InspectionSyncStatus | undefined>;
  knownIds(): Promise<string[]>;
  backfillIds(): Promise<string[]>;
  savedEstablishmentIds(): Promise<string[]>;
  get(id: string): Promise<InspectedEstablishment | undefined>;
  put(establishment: InspectedEstablishment): Promise<void>;
  clearBackfill(id: string): Promise<void>;
  finish(status: InspectionSyncStatus): Promise<void>;
  notify?(asOf: Date): Promise<void>;
}

async function jsonStore(file: string): Promise<Store> {
  const output = path.resolve(file);
  let snapshot: InspectionSnapshot | null = null;
  try {
    snapshot = JSON.parse(await readFile(output, 'utf8')) as InspectionSnapshot;
  } catch (error: any) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const establishments = snapshot?.establishments ?? {};
  return {
    lastStatus: async () => snapshot?.status,
    knownIds: async () => Object.keys(establishments),
    backfillIds: async () => [],
    savedEstablishmentIds: async () => [],
    get: async (id) => establishments[id],
    put: async (e) => {
      establishments[e.id] = e;
    },
    clearBackfill: async () => {},
    finish: async (status) => {
      const sorted = Object.fromEntries(Object.entries(establishments).sort(([a], [b]) => Number(a) - Number(b)));
      await mkdir(path.dirname(output), { recursive: true });
      await writeFile(output, `${JSON.stringify({ status, establishments: sorted }, null, 2)}\n`);
    },
  };
}

async function firestoreStore(): Promise<Store> {
  const { cert, initializeApp, applicationDefault } = await import('firebase-admin/app');
  const { getAuth } = await import('firebase-admin/auth');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { notifyFlaggedRestaurantsFromFirestore } = await import('./notify-flags');
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error('Set FIREBASE_SERVICE_ACCOUNT (service account JSON) or GOOGLE_APPLICATION_CREDENTIALS.');
  }
  initializeApp({ credential: raw ? cert(JSON.parse(raw)) : applicationDefault() });
  const db = getFirestore();
  const auth = getAuth();
  db.settings({ ignoreUndefinedProperties: true });
  return {
    lastStatus: async () => {
      const snap = await db.collection('inspectionSync').doc('status').get();
      return snap.exists ? (snap.data() as InspectionSyncStatus) : undefined;
    },
    knownIds: async () => {
      const snap = await db.collection('establishments').select().get();
      return snap.docs.map((d) => d.id);
    },
    backfillIds: async () => {
      const snap = await db.collection('backfillRequests').limit(MAX_BACKFILL_PER_RUN).get();
      return snap.docs.map((d) => d.id).filter((id) => /^\d{1,12}$/.test(id));
    },
    savedEstablishmentIds: async () => {
      const snap = await db.collection('restaurants').select('establishmentId').get();
      return uniqueCountyIds(snap.docs.map((d) => d.get('establishmentId') as string | undefined));
    },
    get: async (id) => {
      const snap = await db.collection('establishments').doc(id).get();
      return snap.exists ? (snap.data() as InspectedEstablishment) : undefined;
    },
    put: async (e) => {
      await db.collection('establishments').doc(e.id).set(e);
    },
    clearBackfill: async (id) => {
      await db.collection('backfillRequests').doc(id).delete();
    },
    finish: async (status) => {
      await db.collection('inspectionSync').doc('status').set(status);
    },
    notify: async (asOf) => {
      const summary = await notifyFlaggedRestaurantsFromFirestore(db, auth, asOf);
      console.log(
        `Flag alerts: checked ${summary.usersChecked} users, notified ${summary.usersNotified} (${summary.alertsSent} alerts, ${summary.failures} failures).`,
      );
    },
  };
}

function buildEstablishment(
  id: string,
  now: string,
  previous: InspectedEstablishment | undefined,
  item: FeedItem | undefined,
  history: ParsedEstablishment | null,
): InspectedEstablishment | null {
  const name = history?.name || item?.name || previous?.name;
  if (!name) return null;
  const inspections = mergeInspections(
    previous?.inspections ?? [],
    item ? [item.inspection] : [],
    history?.inspections ?? [],
  ).slice(0, MAX_INSPECTIONS_PER_ESTABLISHMENT);
  const lastSeenInFeedAt = item ? now : previous?.lastSeenInFeedAt;
  return {
    id,
    name,
    nameLower: name.toLowerCase(),
    address: history?.address || item?.address || previous?.address || '',
    url: establishmentUrl(id),
    inspections,
    latestInspectionAt: inspections[0]?.date ?? null,
    likelyRestaurant: isLikelyRestaurant(name),
    ...(lastSeenInFeedAt ? { lastSeenInFeedAt } : {}),
    updatedAt: now,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const jsonIndex = args.indexOf('--json');
  const jsonFile = jsonIndex === -1 ? null : args[jsonIndex + 1];
  if (jsonIndex !== -1 && !jsonFile) throw new Error('--json needs an output path.');
  const refreshAll = args.includes('--all');
  const idArgs = args.filter(
    (arg, i) => arg !== '--all' && (jsonIndex === -1 || (i !== jsonIndex && i !== jsonIndex + 1)),
  );
  const extraIds = parseEstablishmentIds(idArgs.map((arg) => arg.trim()));
  const ignored = idArgs.filter((arg) => parseEstablishmentIds([arg.trim()]).length === 0);
  if (ignored.length > 0) console.warn(`Ignoring input that isn't a county ID or record link: ${ignored.join(' ')}`);

  const store = jsonFile ? await jsonStore(jsonFile) : await firestoreStore();

  const xml = await fetchText(COUNTY_FEED_URL);
  const feed = parseFeed(xml);
  const feedError = feedProblem(xml, feed.length);
  if (feedError) throw new Error(feedError);

  const startedAt = new Date();
  const now = startedAt.toISOString();
  const lastSyncAt = (await store.lastStatus())?.updatedAt;
  const gap = hasCoverageGap(lastSyncAt, startedAt);
  const fullRefresh = gap ? 'gap' : refreshAll ? 'requested' : undefined;
  const known = fullRefresh ? await store.knownIds() : [];
  if (gap && lastSyncAt) {
    const message =
      `The last successful sync was ${daysSince(lastSyncAt, startedAt)} days ago, but the county feed only covers ${FEED_WINDOW_DAYS}. ` +
      `Re-syncing all ${known.length} known establishments to recover missed inspections. ` +
      'Establishments first inspected during the gap are not known yet; backfill them by ID.';
    // Shows as an annotation on the GitHub Actions run.
    console.log(`::warning title=Inspection sync gap::${message}`);
  }

  const feedById = new Map(feed.map((item) => [item.establishmentId, item]));
  const requested = await store.backfillIds();
  const savedMissing: string[] = [];
  for (const id of await store.savedEstablishmentIds()) {
    if (needsHistoryBackfill(await store.get(id))) savedMissing.push(id);
  }
  const ids = [...new Set([...feedById.keys(), ...requested, ...savedMissing, ...extraIds, ...known])];
  console.log(
    `Feed: ${feed.length} reports. Backfill requests: ${requested.length}. ` +
      `Saved restaurants missing history: ${savedMissing.length}. ` +
      `${fullRefresh ? `Full refresh (${fullRefresh}): ${known.length} known. ` : ''}Syncing ${ids.length} establishments.`,
  );

  let synced = 0;
  let historyFailures = 0;
  for (const id of ids) {
    let history: ParsedEstablishment | null = null;
    try {
      history = parseHistoryPage(await fetchText(establishmentUrl(id)), id);
      // A report in this week's feed means the page should list at least that inspection.
      if (feedById.has(id) && !history?.inspections.length) {
        historyFailures++;
        console.warn(`Could not parse inspection history for ${id}.`);
      }
    } catch (error) {
      historyFailures++;
      console.warn(`Could not load history for ${id}:`, error);
    }

    const establishment = buildEstablishment(id, now, await store.get(id), feedById.get(id), history);
    if (establishment) {
      await store.put(establishment);
      synced++;
    } else {
      console.warn(`No inspection data found for establishment ${id}.`);
    }
    if (requested.includes(id) && (establishment || history !== null)) await store.clearBackfill(id);
    await sleep(REQUEST_DELAY_MS);
  }

  const historyError = historyProblem(ids.length, historyFailures);
  if (historyError) throw new Error(historyError);

  await store.finish({
    source: COUNTY_FEED_URL,
    county: COUNTY,
    updatedAt: now,
    feedReports: feed.length,
    synced,
    ...(fullRefresh ? { fullRefresh } : {}),
  });
  console.log(`Synced ${synced} establishments.`);
  if (store.notify) {
    await store.notify(startedAt);
  }
}

main().catch(async (error) => {
  console.error(error);
  const errorFile = process.env.IMPORT_ERROR_FILE;
  if (errorFile) {
    await writeFile(errorFile, `${error instanceof Error ? error.message : String(error)}\n`).catch(() => {});
  }
  process.exit(1);
});
