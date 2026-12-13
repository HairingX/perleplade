import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/perleplade/',
  plugins: [
    VitePWA({
      // Every change is saved at once, so a new version can take over by itself.
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        id: '/perleplade/',
        name: 'Perleplader',
        short_name: 'Perleplader',
        description: 'Lav perlemønstre på Hamas plader eller ud fra et foto.',
        lang: 'da',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f4f5f3',
        theme_color: '#f4f5f3',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png}'], navigateFallback: 'index.html' },
    }),
  ],
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
  },
});
