import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  setLogLevel,
  where,
} from 'firebase/firestore';

// Runs against the Firestore emulator: `npm run test:rules`.
let env: RulesTestEnvironment;

const now = '2026-12-21T12:00:00.000Z';

const restaurant = (userId: string, extra: Record<string, unknown> = {}) => ({
  userId,
  name: 'Gailey\'s Breakfast Cafe',
  establishmentId: '59831',
  address: '220 E Walnut St, Springfield, MO',
  cuisine: 'Breakfast',
  priceLevel: 2,
  dietaryOptions: ['vegetarian'],
  personalRating: 4,
  notes: 'Great biscuits',
  createdAt: now,
  updatedAt: now,
  ...extra,
});

const preferences = (userId: string, extra: Record<string, unknown> = {}) => ({
  favoriteCuisines: ['Breakfast', 'Thai'],
  maxPriceLevel: 3,
  dietaryNeeds: ['gluten-free'],
  minHealthScore: 70,
  userId,
  updatedAt: now,
  ...extra,
});

const establishment = {
  id: '59831',
  name: "Gailey's Breakfast Cafe",
  nameLower: "gailey's breakfast cafe",
  address: '220 E Walnut St',
  url: 'https://www1.springfieldmo.gov/foodpermits/EstInsp.aspx?est=59831',
  inspections: [],
  latestInspectionAt: '2026-12-18T10:00:00',
  likelyRestaurant: true,
  updatedAt: now,
};

const alice = () => env.authenticatedContext('alice').firestore();
const bob = () => env.authenticatedContext('bob').firestore();
const guest = () => env.unauthenticatedContext().firestore();

beforeAll(async () => {
  // Denied writes are expected here; keep the SDK from logging each one.
  setLogLevel('silent');
  env = await initializeTestEnvironment({
    projectId: 'demo-safe-diner',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'restaurants', 'bobs-spot'), restaurant('bob'));
    await setDoc(doc(db, 'establishments', '59831'), establishment);
    await setDoc(doc(db, 'inspectionSync', 'status'), {
      source: 'rss',
      county: 'Springfield-Greene',
      updatedAt: now,
      feedReports: 1,
      synced: 1,
    });
  });
});

describe('restaurants', () => {
  it('lets a diner save, edit, list, and delete their own restaurants', async () => {
    const db = alice();
    const ref = await assertSucceeds(addDoc(collection(db, 'restaurants'), restaurant('alice')));
    await assertSucceeds(setDoc(doc(db, 'restaurants', ref.id), restaurant('alice', { name: 'Renamed' })));
    await assertSucceeds(getDocs(query(collection(db, 'restaurants'), where('userId', '==', 'alice'))));
    await assertSucceeds(deleteDoc(doc(db, 'restaurants', ref.id)));
  });

  it('accepts a restaurant with only the required fields', async () => {
    const { establishmentId: _e, address: _a, personalRating: _r, notes: _n, ...minimal } = restaurant('alice');
    await assertSucceeds(addDoc(collection(alice(), 'restaurants'), minimal));
  });

  it('rejects restaurants saved for someone else or with invalid fields', async () => {
    const restaurants = collection(alice(), 'restaurants');
    await assertFails(addDoc(restaurants, restaurant('bob')));
    await assertFails(addDoc(restaurants, restaurant('alice', { verified: true })));
    await assertFails(addDoc(restaurants, restaurant('alice', { priceLevel: 5 })));
    await assertFails(addDoc(restaurants, restaurant('alice', { name: '' })));
    await assertFails(addDoc(restaurants, restaurant('alice', { establishmentId: 'abc' })));
    await assertFails(addDoc(restaurants, restaurant('alice', { personalRating: 6 })));
    await assertFails(addDoc(restaurants, restaurant('alice', { cuisine: '' })));
    await assertFails(addDoc(restaurants, restaurant('alice', { createdAt: '' })));
    await assertFails(addDoc(restaurants, restaurant('alice', { updatedAt: 'x'.repeat(41) })));
    await assertFails(addDoc(collection(guest(), 'restaurants'), restaurant('alice')));
  });

  it('keeps the creation time fixed when a diner edits a restaurant', async () => {
    const db = alice();
    const ref = await assertSucceeds(addDoc(collection(db, 'restaurants'), restaurant('alice')));
    await assertFails(setDoc(ref, restaurant('alice', { createdAt: '2020-01-01T00:00:00.000Z' })));
  });

  it("keeps other diners' restaurants private", async () => {
    const db = alice();
    await assertFails(getDoc(doc(db, 'restaurants', 'bobs-spot')));
    await assertFails(getDocs(collection(db, 'restaurants')));
    await assertFails(setDoc(doc(db, 'restaurants', 'bobs-spot'), restaurant('alice')));
    await assertFails(deleteDoc(doc(db, 'restaurants', 'bobs-spot')));
    await assertSucceeds(getDoc(doc(bob(), 'restaurants', 'bobs-spot')));
  });
});

describe('diningPreferences', () => {
  it('lets a diner save and read their own preferences', async () => {
    const ref = doc(alice(), 'diningPreferences', 'alice');
    await assertSucceeds(setDoc(ref, preferences('alice')));
    await assertSucceeds(setDoc(ref, preferences('alice', { minHealthScore: 85, flagAlertsEnabled: false, alertEmail: 'alice@example.com' })));
    await assertSucceeds(getDoc(ref));
  });

  it("rejects invalid preferences and another diner's document", async () => {
    const db = alice();
    await assertFails(setDoc(doc(db, 'diningPreferences', 'alice'), preferences('alice', { minHealthScore: 101 })));
    await assertFails(setDoc(doc(db, 'diningPreferences', 'alice'), preferences('alice', { maxPriceLevel: 0 })));
    await assertFails(setDoc(doc(db, 'diningPreferences', 'alice'), preferences('alice', { flagAlertsEnabled: 'yes' })));
    await assertFails(setDoc(doc(db, 'diningPreferences', 'alice'), preferences('alice', { alertEmail: 'not-an-email' })));
    await assertFails(setDoc(doc(db, 'diningPreferences', 'alice'), preferences('alice', { updatedAt: 'x'.repeat(41) })));
    await assertFails(setDoc(doc(db, 'diningPreferences', 'alice'), preferences('bob')));
    await assertFails(setDoc(doc(db, 'diningPreferences', 'bob'), preferences('bob')));
    await assertFails(getDoc(doc(db, 'diningPreferences', 'bob')));
  });

  it('denies client access to flagAlertDeliveries', async () => {
    await assertFails(getDoc(doc(alice(), 'flagAlertDeliveries', 'alice_59831')));
    await assertFails(setDoc(doc(alice(), 'flagAlertDeliveries', 'alice_59831'), { userId: 'alice' }));
  });
});

describe('inspection data', () => {
  it('lets signed-in diners run the app queries', async () => {
    const db = alice();
    const establishments = collection(db, 'establishments');
    await assertSucceeds(getDoc(doc(db, 'inspectionSync', 'status')));
    await assertSucceeds(
      getDocs(
        query(establishments, where('latestInspectionAt', '>=', '2026-12-14'), orderBy('latestInspectionAt', 'desc'), limit(300)),
      ),
    );
    await assertSucceeds(getDocs(query(establishments, where(documentId(), 'in', ['59831']))));
    await assertSucceeds(
      getDocs(query(establishments, where('nameLower', '>=', 'gai'), where('nameLower', '<=', 'gai\uf8ff'), limit(10))),
    );
  });

  it('is read-only for clients and hidden from signed-out visitors', async () => {
    await assertFails(setDoc(doc(alice(), 'establishments', '59831'), establishment));
    await assertFails(setDoc(doc(alice(), 'inspectionSync', 'status'), { updatedAt: now }));
    await assertFails(getDoc(doc(guest(), 'establishments', '59831')));
    await assertFails(getDoc(doc(guest(), 'inspectionSync', 'status')));
  });
});

describe('backfillRequests', () => {
  it('lets diners request a history backfill, including one already requested', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'backfillRequests', '59831'), { requestedBy: 'alice', requestedAt: now }));
    await assertSucceeds(setDoc(doc(bob(), 'backfillRequests', '59831'), { requestedBy: 'bob', requestedAt: now }));
  });

  it('rejects malformed requests, reads, and deletes', async () => {
    const db = alice();
    await assertFails(setDoc(doc(db, 'backfillRequests', 'abc'), { requestedBy: 'alice', requestedAt: now }));
    await assertFails(setDoc(doc(db, 'backfillRequests', '59831'), { requestedBy: 'bob', requestedAt: now }));
    await assertFails(setDoc(doc(db, 'backfillRequests', '59831'), { requestedBy: 'alice', requestedAt: now, x: 1 }));
    await assertFails(getDoc(doc(db, 'backfillRequests', '59831')));
    await assertFails(deleteDoc(doc(db, 'backfillRequests', '59831')));
  });
});

describe('everything else', () => {
  it('is denied by default', async () => {
    await assertFails(setDoc(doc(alice(), 'users', 'alice'), { name: 'Alice' }));
    await assertFails(getDoc(doc(alice(), 'healthLogs', 'x')));
  });
});
