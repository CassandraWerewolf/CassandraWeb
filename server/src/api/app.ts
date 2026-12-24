// The API as a Fastify app, without listening: server.ts starts it, and the
// tests drive it with app.inject() (no network).
//
// Every answer is JSON, never cached (Cache-Control: no-store). Errors are
// {"error": "<code>", "message": "<for people>"}. Every /api request goes
// through the auth hook (session.ts) first. The request log (stdout, JSON) has
// the method, address, status, time and user id; never a cookie, a token or
// a password.

import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import { attemptLogin, deleteToken, logout, resolveSession } from '../auth/login.ts';
import { callProc as realCallProc } from '../db/callProc.ts';
import { LocalDoorbell, ValkeyDoorbell } from '../live/doorbell.ts';
import { liveRoutes, type LiveRouteOptions } from '../live/routes.ts';
import { LiveService } from '../live/service.ts';
import { PermissionDenied } from '../permissions.ts';
import type { LogLevel, ValkeyConfig } from './config.ts';
import { apiError } from './errors.ts';
import { authRoutes } from './routes/auth.ts';
import { addSessionHook, type AuthLib, type RequestAuth } from './session.ts';

export { apiError } from './errors.ts';

export interface AppOptions {
  logLevel: LogLevel;
  trustProxy: false | string;
  /** Where the log goes (tests capture it); stdout by default. */
  logStream?: NodeJS.WritableStream;
  /** The live stream is on (cassy_live's password is set). */
  live?: boolean;
  /** The Valkey doorbell; without it the outbox poll alone. */
  valkey?: ValkeyConfig | null;
  /** For tests: faster heartbeats and login checks. */
  liveRoutes?: LiveRouteOptions;
}

/** What the app calls; tests replace parts. */
export interface AppDeps {
  callProc: typeof realCallProc;
  auth: AuthLib;
  /** The live layer (null: off); made from the options unless a test gives one. */
  live: LiveService | null;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** The live layer, or null: routes that change something call live.ring() after their procedure. */
    live: LiveService | null;
  }
}

const realAuth: AuthLib = { resolveSession, attemptLogin, logout, deleteToken };

export function buildApp(options: AppOptions, overrides: Partial<AppDeps> = {}): FastifyInstance {
  const base = { callProc: realCallProc, auth: realAuth, ...overrides };
  const app = Fastify({
    logger: {
      level: options.logLevel,
      serializers: {
        // The finished-request line: its status, and who asked (an id only).
        res: (reply: { statusCode: number; request?: { auth?: RequestAuth | null } }) => ({
          statusCode: reply.statusCode,
          ...(reply.request?.auth?.user ? { uid: reply.request.auth.user.id } : {}),
        }),
      },
      // Belt and braces: the default request log has no headers, but nothing that
      // logs a request or reply in full may print these.
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
      ...(options.logStream ? { stream: options.logStream } : {}),
    },
    trustProxy: options.trustProxy,
    // Ids from the browser stay short; nothing big is posted to this API.
    bodyLimit: 1_048_576,
  });

  const live =
    overrides.live !== undefined
      ? overrides.live
      : options.live
        ? new LiveService({
            doorbell: options.valkey ? new ValkeyDoorbell(options.valkey, app.log) : new LocalDoorbell(),
            log: app.log,
            callProc: base.callProc,
          })
        : null;
  const deps: AppDeps = { ...base, live };
  app.decorate('live', live);
  if (live) {
    app.addHook('onReady', async () => {
      await live.start();
    });
    // Open streams would keep the server from closing: end them first (each browser reconnects to another copy).
    app.addHook('preClose', async () => {
      await live.close();
    });
  }

  // Cookies are read raw: the login code decodes the old site's cookies itself
  // (src/auth/cookies.ts). The plugin hands parseOptions to the cookie parser,
  // though its types call them serialize options; a test checks the raw reading.
  const rawCookies = { decode: (value: string) => value } as unknown as cookie.CookieSerializeOptions;
  void app.register(cookie, { parseOptions: rawCookies });

  app.addHook('onSend', async (_req, reply) => {
    if (!reply.hasHeader('cache-control')) void reply.header('Cache-Control', 'no-store');
  });

  app.setNotFoundHandler((_req, reply) => {
    void reply.code(404).send(apiError('not_found', 'There is nothing at this address.'));
  });

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    if (err instanceof PermissionDenied) {
      return reply.code(403).send(apiError('forbidden', err.message));
    }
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
      addSessionHook(api, deps.auth);
      authRoutes(api, deps.auth);
      liveRoutes(api, deps.live, deps.auth, { callProc: deps.callProc, ...options.liveRoutes });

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
