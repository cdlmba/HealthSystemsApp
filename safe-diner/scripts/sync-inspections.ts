/**
 * Imports Springfield-Greene County food inspection reports into Firestore.
 *
 * - Reads the county RSS feed (a rolling 7 days of reports).
 * - Loads each establishment's full inspection history page.
 * - Also loads any establishments the app asked to backfill
 *   (backfillRequests/{id}) or that are passed as arguments.
 * - If the last successful sync is older than the feed's window, or --all is
 *   passed, re-syncs every known establishment so no inspection is missed.
 * - Writes establishments/{id} and inspectionSync/status.
 *
 * Credentials: FIREBASE_SERVICE_ACCOUNT (service account JSON) or
 * GOOGLE_APPLICATION_CREDENTIALS. Exits non-zero when the feed can't be read
 * or parsed, so the scheduled workflow fails and GitHub sends an alert.
 *
 *   npm run inspections:sync                  # Firestore
 *   npm run inspections:sync -- 71291 59998   # plus backfill these IDs
 *   npm run inspections:sync -- --all         # re-sync every known establishment
 *   npm run inspections:demo                  # write the demo-mode JSON snapshot instead
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  COUNTY_FEED_URL,
  establishmentUrl,
  isLikelyRestaurant,
  mergeInspections,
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
  get(id: string): Promise<InspectedEstablishment | undefined>;
  put(establishment: InspectedEstablishment): Promise<void>;
  clearBackfill(id: string): Promise<void>;
  finish(status: InspectionSyncStatus): Promise<void>;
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
  const { getFirestore } = await import('firebase-admin/firestore');
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error('Set FIREBASE_SERVICE_ACCOUNT (service account JSON) or GOOGLE_APPLICATION_CREDENTIALS.');
  }
  initializeApp({ credential: raw ? cert(JSON.parse(raw)) : applicationDefault() });
  const db = getFirestore();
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
  const extraIds = idArgs.flatMap((arg) => arg.match(/\d{1,12}/g) ?? []);

  const store = jsonFile ? await jsonStore(jsonFile) : await firestoreStore();

  const xml = await fetchText(COUNTY_FEED_URL);
  const feed = parseFeed(xml);
  if (!/<rss[\s>]/i.test(xml)) throw new Error('The county feed did not return RSS; its address or format may have changed.');
  if (feed.length === 0 && /<item>/i.test(xml)) {
    throw new Error('The county feed has reports but none could be parsed; its format may have changed.');
  }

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
  const ids = [...new Set([...feedById.keys(), ...requested, ...extraIds, ...known])];
  console.log(
    `Feed: ${feed.length} reports. Backfill requests: ${requested.length}. ` +
      `${fullRefresh ? `Full refresh (${fullRefresh}): ${known.length} known. ` : ''}Syncing ${ids.length} establishments.`,
  );

  let synced = 0;
  let historyFailures = 0;
  for (const id of ids) {
    let history: ParsedEstablishment | null = null;
    try {
      history = parseHistoryPage(await fetchText(establishmentUrl(id)), id);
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

  if (ids.length > 0 && historyFailures > ids.length / 2) {
    throw new Error(`Could not load inspection history for ${historyFailures} of ${ids.length} establishments.`);
  }

  await store.finish({
    source: COUNTY_FEED_URL,
    county: COUNTY,
    updatedAt: now,
    feedReports: feed.length,
    synced,
    ...(fullRefresh ? { fullRefresh } : {}),
  });
  console.log(`Synced ${synced} establishments.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
