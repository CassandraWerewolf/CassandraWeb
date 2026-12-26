// Starts the API: npm run dev:api (development, restarts on changes, reads
// server/.env) or npm run start:api. Settings: src/api/config.ts.

import { setBggUserAgent } from '../bgg/client.ts';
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

setBggUserAgent(config.bggUserAgent);
configureDb(config.db);
const app = buildApp(config);
if (!config.live) app.log.warn('CASSY_DB_PASSWORD_LIVE is missing: the live stream (GET /api/live) is off.');
else if (!config.valkey) app.log.warn('CASSY_VALKEY_URL is not set: live updates use the 2-second poll alone (typing stays on this API copy).');
if (config.vapidPublicKey === null) app.log.warn('CASSY_VAPID_PUBLIC_KEY is not set: Web Push is off (GET /api/push/key answers null).');
if (config.bggCookieKey === null) {
  app.log.warn('CASSY_COOKIE_KEY is missing or not 32 bytes of base64: "Remember BGG password" is off.');
}

// Stop cleanly: finish the requests in flight, then close the database pools.
let stopping = false;
/**
 * Stops cleanly: finishes the requests in flight, then closes the database pools and exits. Runs once, however many signals come.
 * @param signal - The signal that asked to stop (logged).
 */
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
