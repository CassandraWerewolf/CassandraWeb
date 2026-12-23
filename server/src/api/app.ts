// The API as a Fastify app, without listening: server.ts starts it, and the
// tests drive it with app.inject() (no network).
//
// Every answer is JSON. Errors are {"error": "<code>", "message": "<for people>"}.
// The request log (stdout, JSON) has the method, address, status and time;
// never a cookie, a token or a password.

import Fastify, { type FastifyInstance } from 'fastify';
import { callProc as realCallProc } from '../db/callProc.ts';
import type { LogLevel } from './config.ts';

export interface AppOptions {
  logLevel: LogLevel;
  trustProxy: false | string;
  /** Where the log goes (tests capture it); stdout by default. */
  logStream?: NodeJS.WritableStream;
}

export interface AppDeps {
  callProc: typeof realCallProc;
}

/** The error body every endpoint uses. */
export function apiError(error: string, message: string): { error: string; message: string } {
  return { error, message };
}

export function buildApp(options: AppOptions, deps: AppDeps = { callProc: realCallProc }): FastifyInstance {
  const app = Fastify({
    logger: {
      level: options.logLevel,
      // Belt and braces: the default request log has no headers, but nothing that
      // logs a request or reply in full may print these.
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
      ...(options.logStream ? { stream: options.logStream } : {}),
    },
    trustProxy: options.trustProxy,
    // Ids from the browser stay short; nothing big is posted to this API.
    bodyLimit: 1_048_576,
  });

  app.setNotFoundHandler((_req, reply) => {
    void reply.code(404).send(apiError('not_found', 'There is nothing at this address.'));
  });

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    if (err.validation) {
      return reply.code(400).send(apiError('bad_request', 'The request is missing something or has something wrong in it.'));
    }
    const status = err.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return reply.code(status).send(apiError('bad_request', err.message));
    }
    req.log.error({ err }, 'request failed');
    return reply.code(500).send(apiError('server_error', 'Something went wrong on the server. Please try again.'));
  });

  void app.register(
    async (api) => {
      // Health check for Docker, the deploy smoke test and uptime monitoring:
      // the API is up and its database answers.
      api.get('/health', async (req, reply) => {
        try {
          const [row] = await deps.callProc<{ db_time: string }>('guest', 'health_ping');
          return { status: 'ok', db_time: row?.db_time ?? null };
        } catch (err) {
          req.log.error({ err }, 'health check: the database did not answer');
          return reply.code(503).send(apiError('db_unavailable', 'The database is not answering.'));
        }
      });
    },
    { prefix: '/api' },
  );

  return app;
}
