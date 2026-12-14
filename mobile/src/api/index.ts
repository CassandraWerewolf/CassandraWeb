// The app's only data source. Stores call these functions; screens never do.
// Built with the real API (api/http.ts); `npm run dev` swaps in the mock data
// (api/mock.ts) for design work. See api/source.ts.
export * from '@/api/source'

/** True while the app runs on fake data (the login screen shows test accounts). */
export const isMock = import.meta.env.MODE === 'mock'
