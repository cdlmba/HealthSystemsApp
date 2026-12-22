import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Runs against the Firestore emulator: `npm run test:rules`.
const emulator = process.env.FIRESTORE_EMULATOR_HOST;

const NOW = '2026-12-21T12:00:00.000Z';

const restaurant = (userId: string, overrides: Record<string, unknown> = {}) => ({
  userId,
  name: 'Gem of India',
  establishmentId: '12345',
  address: '211 W Battlefield Rd',
  cuisine: 'Indian',
  priceLevel: 2,
  dietaryOptions: ['Vegetarian', 'Gluten-free'],
  personalRating: 5,
  notes: 'Ask for the lunch buffet.',
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const preferences = (userId: string, overrides: Record<string, unknown> = {}) => ({
  userId,
  favoriteCuisines: ['Indian', 'Thai'],
  maxPriceLevel: 3,
  dietaryNeeds: ['Vegetarian'],
  minHealthScore: 70,
  updatedAt: NOW,
  ...overrides,
});

const without = (value: Record<string, unknown>, key: string) => {
  const { [key]: _removed, ...rest } = value;
  return rest;
};

describe.skipIf(!emulator)('firestore.rules', () => {
  let env: RulesTestEnvironment;
  const alice = () => env.authenticatedContext('alice').firestore();
  const bob = () => env.authenticatedContext('bob').firestore();
  const anon = () => env.unauthenticatedContext().firestore();

  beforeAll(async () => {
    const [host, port] = emulator!.split(':');
    env = await initializeTestEnvironment({
      projectId: 'demo-safe-diner',
      firestore: { host, port: Number(port), rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8') },
    });
  });

  afterAll(() => env?.cleanup());

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'restaurants', 'alice-gem'), restaurant('alice'));
      await setDoc(doc(db, 'diningPreferences', 'alice'), preferences('alice'));
    });
  });

  describe('restaurants', () => {
    it('lets a diner save a restaurant with every field', async () => {
      await assertSucceeds(setDoc(doc(alice(), 'restaurants', 'new'), restaurant('alice')));
    });

    it('lets a diner save a restaurant with only the required fields', async () => {
      const minimal = { userId: 'alice', name: 'Taco Bus', cuisine: 'Mexican', priceLevel: 1, dietaryOptions: [], createdAt: NOW, updatedAt: NOW };
      await assertSucceeds(setDoc(doc(alice(), 'restaurants', 'minimal'), minimal));
    });

    it('lets a diner list and read only their own restaurants', async () => {
      const mine = await assertSucceeds(getDocs(query(collection(alice(), 'restaurants'), where('userId', '==', 'alice'))));
      expect(mine.docs.map((d) => d.id)).toEqual(['alice-gem']);
      await assertFails(getDocs(query(collection(bob(), 'restaurants'), where('userId', '==', 'alice'))));
      await assertFails(getDocs(collection(alice(), 'restaurants')));
      await assertFails(getDoc(doc(bob(), 'restaurants', 'alice-gem')));
      await assertFails(getDoc(doc(anon(), 'restaurants', 'alice-gem')));
    });

    it('rejects saving a restaurant for someone else or while signed out', async () => {
      await assertFails(setDoc(doc(bob(), 'restaurants', 'spoof'), restaurant('alice')));
      await assertFails(setDoc(doc(anon(), 'restaurants', 'anon'), restaurant('alice')));
    });

    it('lets the owner edit and delete, but nobody else', async () => {
      await assertFails(setDoc(doc(bob(), 'restaurants', 'alice-gem'), restaurant('bob')));
      await assertFails(deleteDoc(doc(bob(), 'restaurants', 'alice-gem')));
      await assertSucceeds(
        setDoc(doc(alice(), 'restaurants', 'alice-gem'), without(restaurant('alice', { personalRating: 3, updatedAt: '2026-12-22T00:00:00.000Z' }), 'establishmentId')),
      );
      await assertSucceeds(deleteDoc(doc(alice(), 'restaurants', 'alice-gem')));
    });

    it('keeps the owner and creation time fixed on edit', async () => {
      await assertFails(updateDoc(doc(alice(), 'restaurants', 'alice-gem'), { userId: 'bob' }));
      await assertFails(updateDoc(doc(alice(), 'restaurants', 'alice-gem'), { createdAt: '2020-01-01T00:00:00.000Z' }));
    });

    it.each([
      ['an unknown field', { isAdmin: true }],
      ['an empty name', { name: '' }],
      ['an overlong name', { name: 'x'.repeat(201) }],
      ['an empty cuisine', { cuisine: '' }],
      ['a price level out of range', { priceLevel: 5 }],
      ['a fractional price level', { priceLevel: 2.5 }],
      ['dietary options that are not a list', { dietaryOptions: 'Vegan' }],
      ['too many dietary options', { dietaryOptions: Array.from({ length: 21 }, (_, i) => `opt${i}`) }],
      ['a malformed county record ID', { establishmentId: 'abc' }],
      ['an overlong address', { address: 'x'.repeat(301) }],
      ['a rating out of range', { personalRating: 6 }],
      ['overlong notes', { notes: 'x'.repeat(2001) }],
      ['a non-string timestamp', { updatedAt: 123 }],
      ['an overlong timestamp', { createdAt: 'x'.repeat(41) }],
    ])('rejects %s', async (_label, overrides) => {
      await assertFails(setDoc(doc(alice(), 'restaurants', 'bad'), restaurant('alice', overrides)));
    });

    it.each(['name', 'cuisine', 'priceLevel', 'dietaryOptions', 'createdAt', 'updatedAt'])(
      'rejects a restaurant missing %s',
      async (field) => {
        await assertFails(setDoc(doc(alice(), 'restaurants', 'bad'), without(restaurant('alice'), field)));
      },
    );
  });

  describe('diningPreferences', () => {
    it('lets a diner read and save only their own preferences', async () => {
      await assertSucceeds(getDoc(doc(alice(), 'diningPreferences', 'alice')));
      await assertSucceeds(setDoc(doc(alice(), 'diningPreferences', 'alice'), preferences('alice', { minHealthScore: 85 })));
      await assertFails(getDoc(doc(bob(), 'diningPreferences', 'alice')));
      await assertFails(setDoc(doc(bob(), 'diningPreferences', 'alice'), preferences('alice')));
      await assertFails(setDoc(doc(bob(), 'diningPreferences', 'bob'), preferences('alice')));
      await assertFails(getDoc(doc(anon(), 'diningPreferences', 'alice')));
    });

    it.each([
      ['an unknown field', { isAdmin: true }],
      ['favorite cuisines that are not a list', { favoriteCuisines: 'Thai' }],
      ['too many favorite cuisines', { favoriteCuisines: Array.from({ length: 31 }, (_, i) => `c${i}`) }],
      ['a max budget out of range', { maxPriceLevel: 0 }],
      ['dietary needs that are not a list', { dietaryNeeds: 'Vegan' }],
      ['a minimum health score above 100', { minHealthScore: 101 }],
      ['a negative minimum health score', { minHealthScore: -5 }],
      ['an overlong timestamp', { updatedAt: 'x'.repeat(41) }],
    ])('rejects %s', async (_label, overrides) => {
      await assertFails(setDoc(doc(alice(), 'diningPreferences', 'alice'), preferences('alice', overrides)));
    });
  });

  it('keeps county data read-only for diners', async () => {
    await assertFails(setDoc(doc(alice(), 'establishments', '12345'), { name: 'Fake' }));
    await assertFails(setDoc(doc(alice(), 'inspectionSync', 'status'), { synced: 0 }));
    await assertSucceeds(getDoc(doc(alice(), 'establishments', '12345')));
    await assertFails(getDoc(doc(anon(), 'establishments', '12345')));
  });
});
