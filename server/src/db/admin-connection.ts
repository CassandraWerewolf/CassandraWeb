// Connection settings for admin tools (the procedure deploy step, the test
// setup): root, or another account with the rights they need. Read from the
// environment; the password is never printed.
//
//   CASSY_DB_HOST (127.0.0.1), CASSY_DB_PORT (3306) or CASSY_DB_SOCKET,
//   CASSY_DB_USER (root), CASSY_DB_PASSWORD or CASSY_DB_PASSWORD_FILE,
//   CASSY_DB_NAME (werewolf)

import { readFileSync } from 'node:fs';
import type { ConnectionOptions } from 'mysql2/promise';

/**
 * The admin tools' connection settings, from the CASSY_DB_* environment variables.
 * @param env - The environment to read (process.env by default).
 */
export function adminConnectionOptions(env: NodeJS.ProcessEnv = process.env): ConnectionOptions & { database: string } {
  const opts: ConnectionOptions & { database: string } = {
    user: env.CASSY_DB_USER ?? 'root',
    database: env.CASSY_DB_NAME ?? 'werewolf',
    multipleStatements: false,
    supportBigNumbers: true,
  };
  if (env.CASSY_DB_SOCKET) opts.socketPath = env.CASSY_DB_SOCKET;
  else {
    opts.host = env.CASSY_DB_HOST ?? '127.0.0.1';
    opts.port = Number(env.CASSY_DB_PORT ?? 3306);
  }
  if (env.CASSY_DB_PASSWORD_FILE) opts.password = readFileSync(env.CASSY_DB_PASSWORD_FILE, 'utf8').replace(/\r?\n$/, '');
  else if (env.CASSY_DB_PASSWORD !== undefined) opts.password = env.CASSY_DB_PASSWORD;
  return opts;
}
