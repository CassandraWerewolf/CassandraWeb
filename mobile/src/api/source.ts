// The data source the app is built with: the real API (api/http.ts). In mock mode
// (npm run dev) vite.config.ts points this module at api/mock.ts instead, so the
// mock data never reaches a build.
export * from './http'
