import { defineConfig } from 'vitest/config';

// Firestore security rules tests. They need the Firestore emulator, so run them
// with `npm run test:rules`, which starts it.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    testTimeout: 20000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
});
