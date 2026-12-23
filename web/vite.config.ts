import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

// The desktop site (served at cassandrawerewolf.com/). For now it runs only as a
// mockup on `npm run dev`, reading a snapshot of real data from public/mock/
// (see mock/export-front-page.php); the API comes in phase 5 of the rebuild plan.
export default defineConfig({
  plugins: [
    vue(),
    // Imports only the Vuetify components the app actually uses.
    vuetify({ autoImport: true }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5180, strictPort: true },
})
