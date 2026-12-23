// Starts the API: npm run dev:api (development, restarts on changes, reads
// server/.env) or npm run start:api. Settings: src/api/config.ts.

import { closeDb, configureDb } from '../db/callProc.ts';
import { buildApp } from './app.ts';
import { ConfigError, loadConfig } from './config.ts';

let config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

configureDb(config.db);
const app = buildApp(config);
if (config.bggCookieKey === null) {
  app.log.warn('CASSY_COOKIE_KEY is missing or not 32 bytes of base64: "Remember BGG password" is off.');
}

// Stop cleanly: finish the requests in flight, then close the database pools.
let stopping = false;
async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  app.log.info({ signal }, 'stopping');
  try {
    await app.close();
    await closeDb();
    process.exit(0);
  } catch (err) {
    app.log.error({ err }, 'stopping failed');
    process.exit(1);
  }
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));

try {
  await app.listen({ host: config.host, port: config.port });
} catch (err) {
  app.log.error({ err }, 'could not start');
  await closeDb();
  process.exit(1);
}
