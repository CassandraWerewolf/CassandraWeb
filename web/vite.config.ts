import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

// The desktop site (served at cassandrawerewolf.com/). For now it runs only as a
// mockup on `npm run dev`, reading a snapshot of real data from public/mock/
// (see mock/export-front-page.php). Requests to /api go to the development API
// (npm run dev:api in the repo root, port 3100), as nginx will send them in production.
export default defineConfig({
  plugins: [
    vue(),
    // Imports only the Vuetify components the app actually uses.
    vuetify({ autoImport: true }),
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
    proxy: { '/api': process.env.CASSY_API_URL ?? 'http://127.0.0.1:3100' },
  },
})
