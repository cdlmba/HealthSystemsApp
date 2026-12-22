import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Safe Diner',
        short_name: 'Safe Diner',
        description: 'Springfield restaurants ranked by county health inspections and your preferences.',
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#f5f5f7',
        background_color: '#f5f5f7',
        categories: ['food', 'health', 'lifestyle'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        navigateFallback: '/index.html',
        // Firebase Auth helper pages must reach the network.
        navigateFallbackDenylist: [/^\/__\//],
        runtimeCaching: [
          {
            // Demo-mode inspection snapshot
            urlPattern: ({ url }) => url.pathname.startsWith('/demo/'),
            handler: 'NetworkFirst',
            options: { cacheName: 'safe-diner-demo-data', expiration: { maxEntries: 5 } },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id: string) =>
          id.includes('node_modules/firebase') || id.includes('node_modules/@firebase') ? 'firebase' : undefined,
      },
    },
  },
  test: {
    environment: 'node',
    // Rules tests need the Firestore emulator: `npm run test:rules`.
    exclude: ['**/node_modules/**', 'tests/rules/**'],
  },
} as any);
