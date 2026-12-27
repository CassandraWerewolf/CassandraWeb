import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type ProxyOptions } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import { VitePWA } from 'vite-plugin-pwa'

// Modes:
//   npm run dev      (mock)  fake data in memory (src/mock/), for design work and
//                            mockups: the app's own fetch and live stream are
//                            answered in the browser, so no server is needed;
//   npm run dev:api  (api)   the development API (npm run dev:api in the repo root,
//                            port 3100, or CASSY_API_URL) through this server's
//                            /api and /avatars;
//   npm run dev:site (api)   the same over https (mobile/.cert/, git-ignored), with
//                            the desktop site from its own server at / : one
//                            origin for both, as in production, so they share the
//                            login cookie (CASSY_API_URL: the API the desktop
//                            server uses, so both apps reach the same one);
//   npm run build            the real API on the same site (cassandrawerewolf.com/api).
// The development server listens on the network (port 5181, beside the desktop
// site's 5180), so a phone on the same Wi-Fi can open http://<this Mac>:5181/m/.
// It passes every address outside /m/ to the desktop site's server (CASSY_WEB_URL).
/**
 * Ends the API's answer when the browser goes away. Over HTTP/2 (the https dev site)
 * Node marks a closed stream "finished", so Vite's own check misses it and a live
 * stream the page closed (another room) stays open on the API until it refuses new
 * ones (429). Development only: production has no pass-through.
 */
const closeWithBrowser: ProxyOptions['configure'] = (proxy) => {
  proxy.on('proxyRes', (proxyRes, _req, res) => {
    res.on('close', () => {
      if (!proxyRes.complete) proxyRes.destroy()
    })
  })
}

/**
 * An imported worker script's address with a fingerprint of its contents, e.g.
 * sw-takeover.js?v=1a2b3c4d. A changed file gets a new address, so no phone reuses an
 * old copy from its own cache, and the app's sw.js changes with it, so phones notice
 * the update (Safari may not check imported scripts for changes by themselves).
 *
 * @param address - the address the worker imports
 * @param file - the file's path, relative to this folder
 * @returns the address with ?v=<first 8 hex digits of its SHA-256>
 */
function fingerprinted(address: string, file: string): string {
  const hash = createHash('sha256').update(readFileSync(fileURLToPath(new URL(file, import.meta.url)))).digest('hex')
  return `${address}?v=${hash.slice(0, 8)}`
}

/**
 * The build's version for the Settings drawer, e.g. "7e924e2 · Dec 26", so a player
 * reporting a problem can say which build they have: the commit from CASSY_VERSION
 * (the image build passes it in: the Docker build has no .git), else from git, else
 * "dev"; then the day it was built, in BGG time (the site's clock).
 *
 * @returns the short commit and the build date
 */
function appVersion(): string {
  let commit = process.env.CASSY_VERSION ?? ''
  if (!commit) {
    try {
      commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    } catch {
      commit = 'dev'
    }
  }
  const day = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' })
  return `${commit.slice(0, 7)} · ${day}`
}

export default defineConfig(({ mode }) => ({
  // Served from cassandrawerewolf.com/m/.
  base: '/m/',
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion()) },
  plugins: [
    vue(),
    // Imports only the Vuetify components the app actually uses.
    vuetify({ autoImport: true }),
    // Home-screen app: writes the manifest (and links it in index.html) and a service
    // worker that keeps the app itself (code, styles, fonts, Cassy's pictures) so it
    // opens instantly and still opens offline. API data is never kept: the worker has
    // no rule for /api, and the API says no-store. A new deploy takes over by itself:
    // the app reloads at a quiet moment (src/lib/appUpdate.ts). npm run dev has no worker.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // AppStatus.vue registers it, and reloads for a new version when nothing is being typed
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
        // Not index.html: the server sends the page itself, each time with a fresh
        // nonce for its Content Security Policy, and refuses /m/index.html as a file
        // (server/src/web/site.ts). Precaching it failed the worker's install.
        globPatterns: ['**/*.{js,css,woff2,webp,ico}'],
        // Greek, Cyrillic and Vietnamese letters are rare here: the browser still
        // fetches those font files if a page needs them, just not up front.
        globIgnores: ['**/*-{greek,greek-ext,cyrillic,cyrillic-ext,vietnamese}-*.woff2'],
        cleanupOutdatedCaches: true,
        // A new version takes over at once (lib/appUpdate.ts reloads the app at a quiet
        // moment); the first one on a phone with a pre-rebuild copy reloads that copy
        // itself (public/sw-takeover.js), as its old code can't.
        skipWaiting: true,
        clientsClaim: true,
        // The site's push worker (web/public/push/sw.js): shows each notification and
        // opens its place on a tap, here and on the desktop alike.
        importScripts: [fingerprinted('sw-takeover.js', './public/sw-takeover.js'), fingerprinted('/push/sw.js', '../web/public/push/sw.js')],
        // No precached page to fall back on (vite-plugin-pwa would add index.html).
        navigateFallback: null,
        // The page from the network first (a fresh nonce); the last one fetched only
        // when offline or the network is slow. Every address under /m/ is the same
        // page, so one copy (kept as /m/) serves them all.
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.mode === 'navigate' && url.pathname.startsWith('/m/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'cassandra-page',
              networkTimeoutSeconds: 5,
              cacheableResponse: { statuses: [200] },
              plugins: [{ cacheKeyWillBeUsed: async () => '/m/' }],
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: true,
    port: Number(process.env.CASSY_MOBILE_PORT ?? 5181),
    strictPort: true,
    // https from a phone (Secure login cookies need it off localhost): a self-signed pair.
    ...(process.env.CASSY_MOBILE_CERT && process.env.CASSY_MOBILE_KEY
      ? { https: { cert: readFileSync(process.env.CASSY_MOBILE_CERT), key: readFileSync(process.env.CASSY_MOBILE_KEY) } }
      : {}),
    proxy: {
      // changeOrigin off: the API sees the browser's own site name, so its cross-site
      // check (Origin against Host) passes (see web/vite.config.ts).
      ...(mode === 'api'
        ? {
            '/api': { target: process.env.CASSY_API_URL ?? 'http://127.0.0.1:3100', changeOrigin: false, configure: closeWithBrowser },
            '/avatars': { target: process.env.CASSY_API_URL ?? 'http://127.0.0.1:3100', changeOrigin: false },
            '/ext': { target: process.env.CASSY_API_URL ?? 'http://127.0.0.1:3100', changeOrigin: false },
          }
        : {}),
      // Every other address outside /m/ goes to the main site's development server
      // (web/, https on 5180, self-signed), so the Main site page's frame loads from
      // this same origin, as in production (where one server serves both), and the
      // app can reach into it for the swipe and the pull to refresh.
      '^/(?!m/|m$).*': {
        target: process.env.CASSY_WEB_URL ?? 'https://127.0.0.1:5180',
        secure: false,
        changeOrigin: false,
        ws: true,
      },
    },
  },
}))
