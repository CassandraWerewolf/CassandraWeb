// The API as a Fastify app, without listening: server.ts starts it, and the
// tests drive it with app.inject() (no network).
//
// Every answer is JSON, never cached (Cache-Control: no-store). Errors are
// {"error": "<code>", "message": "<for people>"}. Every /api request goes
// through the auth hook (session.ts) first. The request log (stdout, JSON) has
// the method, address, status, time and user id; never a cookie, a token or
// a password.
//
// Every route declares who may call it (config login, maxLevel or public):
// the app refuses to start otherwise. A procedure's refusal answers as
// refusals.ts says; every change that succeeds rings the live doorbell, so
// the other API copies read the outbox at once.

import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import { attemptLogin, deleteToken, logout, resolveSession } from '../auth/login.ts';
import { callProc as realCallProc, ProcConflict, ProcRefusal } from '../db/callProc.ts';
import { LocalDoorbell, ValkeyDoorbell } from '../live/doorbell.ts';
import { liveRoutes, type LiveRouteOptions } from '../live/routes.ts';
import { LiveService } from '../live/service.ts';
import { DEFAULT_AVATAR_DIR } from '../avatars/names.ts';
import { realThreadChecker, type ThreadChecker } from '../bgg/thread.ts';
import { realUserChecker, type UserChecker } from '../bgg/user.ts';
import { PermissionDenied } from '../permissions.ts';
import type { LogLevel, ValkeyConfig } from './config.ts';
import { apiError } from './errors.ts';
import { refusalAnswer } from './refusals.ts';
import { authRoutes } from './routes/auth.ts';
import { chatRoutes } from './routes/chat.ts';
import { type AvatarRefresher, meRoutes, realAvatarRefresher } from './routes/me.ts';
import { moderationRoutes } from './routes/moderation.ts';
import { passwordRequestRoutes } from './routes/passwordRequest.ts';
import { seatRoutes } from './routes/seats.ts';
import { adminRoutes } from './routes/admin.ts';
import { chatSetupRoutes } from './routes/chatSetup.ts';
import { physicsRoutes } from './routes/physics.ts';
import { prefsRoutes } from './routes/prefs.ts';
import { physicsOrderRoutes } from './routes/physicsOrders.ts';
import { discordRoutes } from './routes/discord.ts';
import { pushRoutes } from './routes/push.ts';
import { discordOnline, type DiscordOnline } from '../discord/online.ts';
import { gamePageRoutes } from './routes/game.ts';
import { playerRoutes } from './routes/players.ts';
import { statRoutes } from './routes/stats.ts';
import { gameRoutes } from './routes/games.ts';
import { orderRoutes } from './routes/orders.ts';
import { BadRequest } from './shapes.ts';
import { addSessionHook, type AuthLib, type RequestAuth } from './session.ts';

export { apiError } from './errors.ts';

/** The app's settings (src/api/config.ts ApiConfig fits; tests pass their own). */
export interface AppOptions {
  /** How much the request log says. */
  logLevel: LogLevel;
  /** false, or the addresses of the proxy in front of the API. */
  trustProxy: false | string;
  /** Where the log goes (tests capture it); stdout by default. */
  logStream?: NodeJS.WritableStream;
  /** The live stream is on (cassy_live's password is set). */
  live?: boolean;
  /** The Valkey doorbell; without it the outbox poll alone. */
  valkey?: ValkeyConfig | null;
  /** For tests: faster heartbeats and login checks. */
  liveRoutes?: LiveRouteOptions;
  /** The avatars folder (CASSY_AVATAR_DIR). */
  avatarDir?: string;
  /** BGG's XML API token, or null: avatar refreshes report an error. */
  bggToken?: string | null;
  /** Read Discord's count for the footer badge; false: the badge shows no count. */
  discordWidget?: boolean;
  /** Web Push's VAPID public key (GET /api/push/key); null or missing: push is off. */
  vapidPublicKey?: string | null;
}

/** What the app calls; tests replace parts. */
export interface AppDeps {
  callProc: typeof realCallProc;
  auth: AuthLib;
  /** The live layer (null: off); made from the options unless a test gives one. */
  live: LiveService | null;
  /** POST /api/me/avatar/refresh's BGG work; tests give a fake. */
  refreshAvatar: AvatarRefresher;
  /** Is there a BGG thread with this number (step 5.5a); tests give a fake. */
  checkThread: ThreadChecker;
  /** Does BGG know a name (a moderator adding a player with no account)? */
  checkUser: UserChecker;
  /** The footer's Discord count; tests give a fake. */
  discordOnline: DiscordOnline;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** The live layer, or null: routes that change something call live.ring() after their procedure. */
    live: LiveService | null;
  }
}

const realAuth: AuthLib = { resolveSession, attemptLogin, logout, deleteToken };

/**
 * The API as a Fastify app, every route registered, not yet listening.
 * @param options - the settings (log level, proxy, live stream, keys)
 * @param overrides - parts tests replace (database calls, logins, BGG, the live layer)
 * @returns the app: server.ts calls listen(); tests call inject()
 * @throws at start-up (onRoute) when a route declares no access rule
 */
export function buildApp(options: AppOptions, overrides: Partial<AppDeps> = {}): FastifyInstance {
  const base = {
    callProc: realCallProc,
    auth: realAuth,
    refreshAvatar: realAvatarRefresher({ dir: options.avatarDir ?? DEFAULT_AVATAR_DIR, bggToken: options.bggToken ?? null }),
    checkThread: realThreadChecker(options.bggToken ?? null),
    checkUser: realUserChecker(options.bggToken ?? null),
    discordOnline: options.discordWidget === false ? async () => null : discordOnline(),
    ...overrides,
  };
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

  // Every API answer is data, never a page or a script: nosniff stops a browser from
  // guessing another type, and this policy lets nothing in an answer run, load or be
  // framed even if one were opened directly. (Phase 9's page and file serving sends
  // its own headers: server/src/web/page.ts.)
  app.addHook('onSend', async (_req, reply) => {
    if (!reply.hasHeader('cache-control')) void reply.header('Cache-Control', 'no-store');
    void reply.header('X-Content-Type-Options', 'nosniff');
    if (!reply.hasHeader('content-security-policy')) {
      void reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    }
  });

  app.setNotFoundHandler((_req, reply) => {
    void reply.code(404).send(apiError('not_found', 'There is nothing at this address.'));
  });

  // Every /api route says who may call it; a route that doesn't is a bug, caught at start-up.
  app.addHook('onRoute', (route) => {
    if (!route.url.startsWith('/api/')) return;
    const c = route.config ?? {};
    if (!c.login && !c.maxLevel && !c.public) {
      throw new Error(`${route.method} ${route.url} declares no access rule (config login, maxLevel or public)`);
    }
  });

  // A change that went through: tell every API copy to read the outbox.
  app.addHook('onResponse', async (req, reply) => {
    if (live && req.method !== 'GET' && req.method !== 'HEAD' && reply.statusCode < 300) live.ring();
  });

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    if (err instanceof ProcRefusal) {
      const refusal = refusalAnswer(err.code, req.routeOptions.config.refusals);
      if (refusal && refusal.status < 500) return reply.code(refusal.status).send(apiError(err.code, refusal.message));
      req.log.error({ procedure: err.procedure, code: err.code }, 'a procedure refusal with no answer in refusals.ts');
      return reply.code(500).send(apiError('server_error', 'Something went wrong on the server. Please try again.'));
    }
    if (err instanceof BadRequest) {
      return reply.code(400).send(apiError('bad_request', err.message));
    }
    if (err instanceof ProcConflict) {
      req.log.error({ procedure: err.procedure, errno: err.errno }, 'a foreign key refused a change');
      return reply.code(409).send(apiError('conflict', 'That changed while you were working. Please reload and try again.'));
    }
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
      chatRoutes(api);
      orderRoutes(api);
      gameRoutes(api);
      gamePageRoutes(api);
      playerRoutes(api);
      statRoutes(api);
      meRoutes(api, deps.refreshAvatar);
      moderationRoutes(api, deps.checkThread);
      seatRoutes(api, deps.checkUser);
      chatSetupRoutes(api);
      adminRoutes(api);
      physicsRoutes(api);
      prefsRoutes(api);
      physicsOrderRoutes(api);
      discordRoutes(api, deps.discordOnline);
      pushRoutes(api, options.vapidPublicKey ?? null);
      passwordRequestRoutes(api, deps.checkUser);

      // Health check for Docker, the deploy smoke test and uptime monitoring:
      // the API is up and its database answers.
      api.get('/health', { config: { public: true } }, async (req, reply) => {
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
