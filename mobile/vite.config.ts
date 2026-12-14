import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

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
            // The VM's certificate is self-signed, hence secure: false.
            '/api': { target: process.env.CASSY_VM ?? 'https://172.16.69.133:8443', changeOrigin: true, secure: false },
          },
        }
      : undefined,
}))
