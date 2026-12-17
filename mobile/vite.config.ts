import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import { VitePWA } from 'vite-plugin-pwa'

// Modes:
//   npm run dev     (mock)  fake data in memory, for design work;
//   npm run dev:vm  (vm)    the real API in the dev VM, through this server's /api;
//   npm run build           the real API on the same site (cassandrawerewolf.com/api).
// CASSY_VM overrides the dev VM's address.
export default defineConfig(({ mode }) => ({
  // Served from cassandrawerewolf.com/m/.
  base: '/m/',
  plugins: [
    vue(),
    // Imports only the Vuetify components the app actually uses.
    vuetify({ autoImport: true }),
    // Home-screen app: writes the manifest (and links it in index.html) and a service
    // worker that keeps the app itself (code, styles, fonts, Cassy's pictures) so it
    // opens instantly and still opens offline. API data is never kept: the worker has
    // no rule for /api, and the API says no-store. A new deploy is offered with a
    // "Reload" snackbar (src/components/AppStatus.vue). npm run dev has no worker.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false, // AppStatus.vue registers it through useRegisterSW
      includeManifestIcons: false, // icons are only fetched when added to a home screen
      manifest: {
        id: '/m/',
        name: 'Cassandra',
        short_name: 'Cassandra',
        description: 'Your Cassandra Werewolf games, chat rooms and sign-ups, made for your phone.',
        start_url: '/m/',
        scope: '/m/',
        display: 'standalone',
        background_color: '#0a0f1f',
        theme_color: '#0a0f1f',
        // Head-and-shoulders crops of Cassy (see the README); the maskable one is
        // looser, as Android trims it to its central 80%.
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,webp,ico}'],
        // Greek, Cyrillic and Vietnamese letters are rare here: the browser still
        // fetches those font files if a page needs them, just not up front.
        globIgnores: ['**/*-{greek,greek-ext,cyrillic,cyrillic-ext,vietnamese}-*.woff2'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: [
      // Mock mode only: the mock data stands in for the real API (see src/api/source.ts).
      ...(mode === 'mock'
        ? [{ find: /^@\/api\/source$/, replacement: fileURLToPath(new URL('./src/api/mock.ts', import.meta.url)) }]
        : []),
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
    ],
  },
  server:
    mode === 'vm'
      ? {
          proxy: {
            // The VM's certificate is self-signed, hence secure: false. /avatars: the
            // players' BGG avatars, which the API's avatar URLs point at.
            '/api': { target: process.env.CASSY_VM ?? 'https://172.16.69.50:8443', changeOrigin: true, secure: false },
            '/avatars': { target: process.env.CASSY_VM ?? 'https://172.16.69.50:8443', changeOrigin: true, secure: false },
          },
        }
      : undefined,
}))
