import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { markdownPages } from './markdown'

// The web app's tests: components and stores in happy-dom (a browser stand-in),
// with a fake API (test/fakeApi.ts): no server, no database.
export default defineConfig({
  plugins: [vue(), markdownPages()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'happy-dom',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    // Vuetify's components import their CSS: let Vite handle it.
    server: { deps: { inline: ['vuetify'] } },
  },
})
