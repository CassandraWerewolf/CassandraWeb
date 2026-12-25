import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// The mobile app's tests: its helpers, stores and screens in happy-dom (a browser
// stand-in). No server, no database; screens run on the mock server (test/mountApp.ts).
export default defineConfig({
  plugins: [vue()],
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
