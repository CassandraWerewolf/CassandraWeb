import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type ProxyOptions } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import { markdownPages } from './markdown'

// The desktop site (served at cassandrawerewolf.com/). On `npm run dev`, requests to
// /api and /ext go to the development API (npm run dev:api in the repo root,
// port 3100); in production the API serves the site itself.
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

export default defineConfig({
  plugins: [
    vue(),
    // Imports only the Vuetify components the app actually uses.
    vuetify({ autoImport: true }),
    // Guides kept in docs/ as Markdown become Help pages (markdown.ts).
    markdownPages(),
  ],
  // The browser tests' copy keeps its own dependency cache (CASSY_VITE_CACHE), so it
  // can run beside the development server without the two rewriting one cache.
  cacheDir: process.env.CASSY_VITE_CACHE,
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // The browser tests (e2e/run.sh) start their own copy on another port, against
    // their own API: CASSY_WEB_PORT and CASSY_API_URL.
    port: Number(process.env.CASSY_WEB_PORT ?? 5180),
    strictPort: true,
    // https for testing from a phone (Secure login cookies need it off localhost): set
    // CASSY_WEB_CERT and CASSY_WEB_KEY to a self-signed pair (web/.cert/, git-ignored).
    ...(process.env.CASSY_WEB_CERT && process.env.CASSY_WEB_KEY
      ? { https: { cert: readFileSync(process.env.CASSY_WEB_CERT), key: readFileSync(process.env.CASSY_WEB_KEY) } }
      : {}),
    // changeOrigin off: the API sees the browser's own site name, so its cross-site
    // check (Origin against Host) passes where the browser sends no Sec-Fetch-Site:
    // plain http on a home-network address, as from a phone (Vite's short form
    // would rewrite Host to the API's address, and every login would be refused).
    proxy: {
      '/api': { target: process.env.CASSY_API_URL ?? 'http://127.0.0.1:3100', changeOrigin: false, configure: closeWithBrowser },
      // Outside pictures (Giphy, Tenor) are rebuilt by the API too.
      '/ext': { target: process.env.CASSY_API_URL ?? 'http://127.0.0.1:3100', changeOrigin: false, configure: closeWithBrowser },
    },
  },
})
