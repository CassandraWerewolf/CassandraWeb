// Writing to BGG as Cassandra: logging in, replying in a thread, editing a
// post, and GeekMail (inventory: bin/bgg/authenticate.pl, reply_thread.pl,
// edit_article.pl, send_geekmail.pl, bin/post_thread_pipe.pl,
// create_thread.pl and the BGG class in werewolf/php/bgg.php). Used by the
// jobs service (phase 6, step 6): the tally posts and the BGG outbox
// (Bgg_actions); and by the API for the two writes a person makes as
// themselves, with their own BGG password (src/bgg/asUser.ts).
//
// The same requests the Perl made:
//   log in    POST https://boardgamegeek.com/login/api/v1, JSON credentials;
//             BGG answers with a SessionID cookie, sent afterwards as
//             "Authorization: GeekAuth <id>"
//   reply     POST https://api.geekdo.com/api/article, a form (rollsEnabled=0,
//             threadid, replytoid, body); JSON answer with the new post's id
//   edit      PATCH https://api.geekdo.com/api/article/<id>, JSON (rollsEnabled, body)
//   GeekMail  POST https://boardgamegeek.com/geekmail_controller.php, a form
//             (action=save, B1=Send, touser, subject, body[, savecopy=1])
//   thread    POST https://boardgamegeek.com/api/thread, JSON (subject, body,
//             forumuid as text, rollsEnabled false), with every cookie the
//             login set (not the GeekAuth header) and Origin set, as BGG's
//             own page sends it (seen in Todd's browser test, 2026-12-26;
//             Cassandra's test thread showed SessionID alone gets 403); BGG answers 201 {"type":"thread","id":"<thread>",
//             "href":...}, with no post id (the first post is reached at
//             /thread/<id>/new). Off unless CASSY_BGG_CREATE_THREADS=on, and
//             only in the forum CASSY_BGG_FORUM_ID names.
// What changed: the answers are read. The old scripts ignored them (the
// player-list edit and GeekMail even ran in the background), logged in again
// for every script, and passed the password on command lines. Here the login
// token is kept in memory only (never logged), a 401 or 403 logs in once more
// and tries again, and writes go one at a time, a little apart.
//
// Every result is one of:
//   sent     BGG answered 2xx
//   failed   nothing was done: BGG refused (4xx), couldn't be reached, or we
//            stopped before sending (writing to that thread or person isn't
//            allowed here); safe to try again
//   unknown  the request went out but the answer was lost (a time-out after
//            sending, a 5xx, or a redirect): it may or may not have happened,
//            so it is never sent again by itself
//
// Nothing here runs unless CASSY_BGG_WRITE=on (bggWriterFromEnv), so a
// development copy with real games in it can't post into their threads.

import { bggUserAgent } from './client.ts';

/** Where Cassandra logs in to BGG. */
export const BGG_LOGIN_URL = 'https://boardgamegeek.com/login/api/v1';
/** Where posts (articles) are made and edited. */
export const BGG_ARTICLE_URL = 'https://api.geekdo.com/api/article';
/** Where a new thread is made (the session goes as the SessionID cookie). */
export const BGG_THREAD_URL = 'https://boardgamegeek.com/api/thread';
/** Where GeekMail is sent. */
export const BGG_GEEKMAIL_URL = 'https://boardgamegeek.com/geekmail_controller.php';
/** How long one write to BGG may take, in ms. */
export const WRITE_TIMEOUT_MS = 30_000;
/** Writes at least this far apart. */
export const WRITE_GAP_MS = 2_000;
/** After BGG refuses the login, don't ask again before this (no lock-outs). */
export const LOGIN_RETRY_MS = 15 * 60_000;
const ANSWER_MAX_BYTES = 1_000_000;

/** A BGG login (Cassandra's, or a person's own for one request). Kept in memory only; never logged. */
export interface BggCredentials {
  username: string;
  password: string;
}

/**
 * A write's outcome: sent (BGG answered 2xx), failed (nothing was done; safe to try again) or unknown (it may have happened; never sent again by itself).
 */
export type WriteResult =
  /** threadId: only for a new thread (null when BGG's answer didn't say). */
  | { kind: 'sent'; status: number; postId: number | null; threadId?: number | null }
  /** notAllowed: stopped here by CASSY_BGG_WRITE_THREADS or _MAIL_TO; login: logging in failed. */
  | { kind: 'failed'; reason: string; notAllowed?: true; login?: true }
  | { kind: 'unknown'; reason: string };

/** Options for {@link BggWriter}: where writing is allowed, pacing, and stand-ins for tests. */
export interface BggWriterOptions {
  fetch?: typeof fetch;
  /** Only these threads may get replies and edits (CASSY_BGG_WRITE_THREADS); null: any. */
  threads?: ReadonlySet<number> | null;
  /** Only these BGG names may get GeekMail (CASSY_BGG_MAIL_TO, compared ignoring case); null: anyone. */
  mailTo?: ReadonlySet<string> | null;
  /** The forum new threads go in (CASSY_BGG_CREATE_THREADS=on, CASSY_BGG_FORUM_ID); null: no new threads. */
  threadForum?: number | null;
  /** The least time between two writes, in ms. */
  gapMs?: number;
  /** How long one write may take, in ms (default {@link WRITE_TIMEOUT_MS}). */
  timeoutMs?: number;
  /** For tests. */
  now?: () => number;
  /** For tests: waits `ms`. */
  sleep?: (ms: number) => Promise<void>;
}

interface Answer {
  status: number;
  /** Only for a 2xx answer. */
  text: string | null;
  setCookies: string[];
}

type Sent = { answer: Answer } | { failed: string } | { unknown: string };

// Errors fetch gives when nothing reached BGG (refused, no such host, no
// connection, a bad certificate): definitely not done.
const NOT_SENT_CODES = new Set([
  'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT',
  'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID',
]);

/** The error code (ECONNRESET, …) of an error or one of its causes, or null. */
function errorCode(err: unknown): string | null {
  let e: unknown = err;
  for (let i = 0; i < 4 && e && typeof e === 'object'; i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

/** Reads an answer's text; null when it is larger than ANSWER_MAX_BYTES. */
async function readText(response: Response): Promise<string | null> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > ANSWER_MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The post id in an article answer ({"id": "123", ...}), or null. */
export function postIdFromAnswer(text: string | null): number | null {
  if (!text) return null;
  try {
    const id = (JSON.parse(text) as { id?: unknown } | null)?.id;
    const n = typeof id === 'number' ? id : typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : NaN;
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/**
 * The thread id in a new thread's answer ({"type": "thread", "id": "123", "href": ...}), or null.
 * @param text - BGG's answer to POST /api/thread
 * @returns the new thread's id, or null when the answer doesn't name one
 */
export function threadIdFromAnswer(text: string | null): number | null {
  if (!text) return null;
  try {
    const a = JSON.parse(text) as { type?: unknown; id?: unknown } | null;
    const id = a?.type === 'thread' ? a.id : undefined;
    const n = typeof id === 'number' ? id : typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : NaN;
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** How one request is sent, past its address, method and body. */
interface SendOptions {
  /** The Referer header (default: BGG's home page). */
  referer?: string;
  /** The Origin header, when BGG's page sends one. */
  origin?: string;
  /** Send every cookie the login set (boardgamegeek.com/api), not the GeekAuth header (api.geekdo.com). */
  cookie?: boolean;
}

/** The SessionID cookie BGG sets at login, or null. */
export function sessionIdFrom(setCookies: readonly string[]): string | null {
  for (const c of setCookies) {
    const m = /^\s*SessionID=([^;\s]+)/.exec(c);
    if (m && m[1] !== 'deleted') return m[1]!;
  }
  return null;
}

/**
 * Every cookie BGG set at login, as one Cookie header ("a=1; b=2"); cleared ones left out.
 * boardgamegeek.com/api/thread answers 403 to SessionID alone (Cassandra's test thread, 2026-12-26).
 * @param setCookies - the login answer's Set-Cookie headers
 */
export function loginCookies(setCookies: readonly string[]): string {
  return setCookies
    .map((c) => c.split(';')[0]!.trim())
    .filter((c) => /^[^=\s]+=/.test(c) && !c.endsWith('=deleted'))
    .join('; ');
}

/** The result for a write to a thread this copy may not write to. */
const threadNotAllowed = (threadId: number): WriteResult => ({
  kind: 'failed', reason: `thread ${threadId} isn't allowed here (CASSY_BGG_WRITE_THREADS)`, notAllowed: true,
});

/** Fields as a URL-encoded form body. */
const form = (fields: Record<string, string>): string => new URLSearchParams(fields).toString();

/**
 * Writes to BGG as one account (Cassandra, or a person sending as themselves): replies, edits, new threads and GeekMail, one at a time, logging in as needed.
 * @see bggWriterFromEnv, the only way the jobs service makes one; src/bgg/asUser.ts, the API's.
 */
export class BggWriter {
  readonly #credentials: BggCredentials;
  readonly #fetch: typeof fetch;
  readonly #threads: ReadonlySet<number> | null;
  readonly #mailTo: ReadonlySet<string> | null;
  readonly #threadForum: number | null;
  readonly #gapMs: number;
  readonly #timeoutMs: number;
  readonly #now: () => number;
  readonly #sleep: (ms: number) => Promise<void>;
  #token: string | null = null;
  /** Every cookie the login set, for boardgamegeek.com/api (see {@link loginCookies}). Never logged. */
  #cookies = '';
  #loginRefusedAt = -Infinity;
  #lastWriteAt = -Infinity;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(credentials: BggCredentials, options: BggWriterOptions = {}) {
    this.#credentials = credentials;
    this.#fetch = options.fetch ?? fetch;
    this.#threads = options.threads ?? null;
    this.#mailTo = options.mailTo ? new Set([...options.mailTo].map((n) => n.toLowerCase())) : null;
    this.#threadForum = options.threadForum ?? null;
    this.#gapMs = options.gapMs ?? WRITE_GAP_MS;
    this.#timeoutMs = options.timeoutMs ?? WRITE_TIMEOUT_MS;
    this.#now = options.now ?? Date.now;
    this.#sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** May replies and edits go to this thread here? */
  allowsThread(threadId: number): boolean {
    return this.#threads === null || this.#threads.has(threadId);
  }

  /** May GeekMail go to every one of these names here? */
  allowsMail(names: readonly string[]): boolean {
    return this.#mailTo === null || names.every((n) => this.#mailTo!.has(n.toLowerCase()));
  }

  /** The forum new threads may go in; null: making threads is off. */
  get threadForum(): number | null {
    return this.#threadForum;
  }

  /** Logged in, or able to log in now. False after BGG refused the login, for LOGIN_RETRY_MS. */
  async ready(): Promise<boolean> {
    return (await this.#login()) === null;
  }

  /**
   * Replies in a thread as this account.
   * @param threadId - The BGG thread.
   * @param replyToId - The post replied to, or null.
   * @param body - The post's text, in BGG markup.
   */
  reply(threadId: number, replyToId: number | null, body: string): Promise<WriteResult> {
    if (!this.allowsThread(threadId)) return Promise.resolve(threadNotAllowed(threadId));
    const fields: Record<string, string> = { rollsEnabled: '0', threadid: String(threadId), body };
    if (replyToId !== null) fields.replytoid = String(replyToId);
    return this.#write((auth) => this.#send(BGG_ARTICLE_URL, 'POST', auth, 'application/x-www-form-urlencoded', form(fields)), 'post');
  }

  /**
   * A new thread in the forum (only the one CASSY_BGG_FORUM_ID names, and
   * only with CASSY_BGG_CREATE_THREADS=on), as BGG's own page makes one (see
   * the top of this file). Sent: threadId is the new thread (null when BGG's
   * answer didn't say); postId is null, since BGG doesn't give the first post's id.
   */
  createThread(forumId: number, subject: string, body: string): Promise<WriteResult> {
    if (this.#threadForum === null || forumId !== this.#threadForum) {
      return Promise.resolve({ kind: 'failed', reason: `new threads in forum ${forumId} aren't allowed here (CASSY_BGG_CREATE_THREADS)`, notAllowed: true });
    }
    const json = JSON.stringify({ subject, body, forumuid: String(forumId), rollsEnabled: false });
    return this.#write(
      (auth) => this.#send(BGG_THREAD_URL, 'POST', auth, 'application/json', json, { cookie: true, origin: 'https://boardgamegeek.com' }),
      'thread',
    );
  }

  /**
   * Edits one of Cassandra's posts.
   * @param articleId - The post to edit.
   * @param threadId - Its thread (checked against the threads allowed here).
   * @param body - The post's new text, in BGG markup.
   */
  edit(articleId: number, threadId: number, body: string): Promise<WriteResult> {
    if (!this.allowsThread(threadId)) return Promise.resolve(threadNotAllowed(threadId));
    const json = JSON.stringify({ rollsEnabled: 0, body });
    return this.#write((auth) => this.#send(`${BGG_ARTICLE_URL}/${articleId}`, 'PATCH', auth, 'application/json', json), 'none');
  }

  /** GeekMail from this account to one or more BGG names (one mail; BGG has no cc). saveCopy: keep a copy in the sender's sent mail. */
  geekmail(to: readonly string[], subject: string, body: string, saveCopy = false): Promise<WriteResult> {
    if (!this.allowsMail(to)) return Promise.resolve({ kind: 'failed', reason: "a recipient isn't allowed here (CASSY_BGG_MAIL_TO)", notAllowed: true });
    const fields: Record<string, string> = { action: 'save', B1: 'Send', touser: to.join(', '), subject, body };
    if (saveCopy) fields.savecopy = '1';
    return this.#write(
      (auth) => this.#send(BGG_GEEKMAIL_URL, 'POST', auth, 'application/x-www-form-urlencoded', form(fields), { referer: 'https://boardgamegeek.com/geekmail' }),
      'none',
    );
  }

  /** One write at a time, at least the gap apart; logs in first, and once more after a 401 or 403. */
  #write(send: (auth: string) => Promise<Sent>, ids: 'post' | 'thread' | 'none'): Promise<WriteResult> {
    const run = async (): Promise<WriteResult> => {
      const wait = this.#lastWriteAt + this.#gapMs - this.#now();
      if (wait > 0) await this.#sleep(wait);
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const loginProblem = await this.#login();
          if (loginProblem) return { kind: 'failed', reason: loginProblem, login: true };
          const sent = await send(this.#token!);
          if ('failed' in sent) return { kind: 'failed', reason: sent.failed };
          if ('unknown' in sent) return { kind: 'unknown', reason: sent.unknown };
          const { status, text } = sent.answer;
          if (status >= 200 && status < 300) {
            if (ids === 'thread') return { kind: 'sent', status, postId: null, threadId: threadIdFromAnswer(text) };
            return { kind: 'sent', status, postId: ids === 'post' ? postIdFromAnswer(text) : null };
          }
          if (status === 401 || status === 403) {
            this.#token = null; // the session ran out: log in again, once
            continue;
          }
          if (status >= 400 && status < 500) return { kind: 'failed', reason: `BGG answered ${status}` };
          return { kind: 'unknown', reason: `BGG answered ${status}` };
        }
        return { kind: 'failed', reason: 'BGG refused the request after a fresh login', login: true };
      } finally {
        this.#lastWriteAt = this.#now();
      }
    };
    const result = this.#queue.then(run, run);
    this.#queue = result.catch(() => undefined);
    return result;
  }

  /** Null when logged in (now or already); else why not. */
  async #login(): Promise<string | null> {
    if (this.#token) return null;
    if (this.#now() - this.#loginRefusedAt < LOGIN_RETRY_MS) return 'BGG refused the login a short while ago';
    const json = JSON.stringify({ credentials: { username: this.#credentials.username, password: this.#credentials.password } });
    const sent = await this.#send(BGG_LOGIN_URL, 'POST', null, 'application/json', json);
    if ('failed' in sent) return `login: ${sent.failed}`;
    if ('unknown' in sent) return `login: ${sent.unknown}`;
    const { status, setCookies } = sent.answer;
    const token = status >= 200 && status < 300 ? sessionIdFrom(setCookies) : null;
    if (token) {
      this.#token = token;
      this.#cookies = loginCookies(setCookies);
      return null;
    }
    if ((status >= 200 && status < 300) || status === 400 || status === 401 || status === 403) {
      this.#loginRefusedAt = this.#now();
      return `BGG refused the login (${status})`;
    }
    return `login: BGG answered ${status}`;
  }

  async #send(url: string, method: string, auth: string | null, type: string, body: string, opts: SendOptions = {}): Promise<Sent> {
    const agent = bggUserAgent();
    if (!agent) return { failed: 'CASSY_BGG_USER_AGENT is not set, so nothing is sent to BGG' };
    const headers: Record<string, string> = { 'User-Agent': agent, 'Content-Type': type, Referer: opts.referer ?? 'https://boardgamegeek.com/' };
    if (opts.origin) headers.Origin = opts.origin;
    if (auth) {
      if (opts.cookie) headers.Cookie = this.#cookies || `SessionID=${auth}`;
      else headers.Authorization = `GeekAuth ${auth}`;
    }
    let response: Response;
    try {
      response = await this.#fetch(url, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(this.#timeoutMs) });
    } catch (err) {
      const code = errorCode(err);
      if (code && NOT_SENT_CODES.has(code)) return { failed: `BGG couldn't be reached (${code})` };
      const name = err instanceof Error ? err.name : '';
      return { unknown: name === 'TimeoutError' || name === 'AbortError' ? 'no answer in time' : `the request broke off${code ? ` (${code})` : ''}` };
    }
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      return { unknown: `BGG answered ${response.status} (a redirect)` };
    }
    if (response.status < 200 || response.status >= 300) {
      await response.body?.cancel();
      return { answer: { status: response.status, text: null, setCookies } };
    }
    let text: string | null = null;
    try {
      text = await readText(response);
    } catch {
      // The write went through; only its answer is lost (a reply's post id).
    }
    return { answer: { status: response.status, text, setCookies } };
  }
}

/** A list setting ("1, 2 ,3") as its items; null when unset or empty. */
function listSetting(value: string | undefined): string[] | null {
  const items = (value ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');
  return items.length > 0 ? items : null;
}

/** Where writing to BGG may go, from CASSY_BGG_WRITE_THREADS and CASSY_BGG_MAIL_TO (null: anywhere). */
export interface BggWriteLimits {
  threads: ReadonlySet<number> | null;
  mailTo: ReadonlySet<string> | null;
}

/**
 * CASSY_BGG_WRITE_THREADS and CASSY_BGG_MAIL_TO, read the same way for the
 * jobs service and the API.
 * @param env - The settings.
 * @returns The limits, or the problem with them (never a value).
 */
export function bggWriteLimitsFromEnv(env: NodeJS.ProcessEnv): BggWriteLimits | { problem: string } {
  const threads = listSetting(env.CASSY_BGG_WRITE_THREADS);
  if (threads && threads.some((t) => !/^[1-9]\d*$/.test(t))) return { problem: 'CASSY_BGG_WRITE_THREADS must be thread ids, comma-separated' };
  const mailTo = listSetting(env.CASSY_BGG_MAIL_TO);
  return { threads: threads ? new Set(threads.map(Number)) : null, mailTo: mailTo ? new Set(mailTo) : null };
}

/**
 * The writer the jobs service uses, from its settings: null (with why) unless
 * CASSY_BGG_WRITE=on and Cassandra's BGG name and password are set.
 *   CASSY_BGG_WRITE             on: write to BGG; anything else: don't
 *   BGG_USERNAME                Cassandra's BGG name
 *   BGG_PASSWORD                her password, or BGG_PASSWORD_FILE
 *   CASSY_BGG_WRITE_THREADS     optional: only these thread ids (comma-separated)
 *   CASSY_BGG_MAIL_TO           optional: GeekMail only to these BGG names
 *   CASSY_BGG_CREATE_THREADS    on: Cassandra may make new threads (automod), in
 *                               the forum CASSY_BGG_FORUM_ID names; anything
 *                               else: never. Keep it off until the request is
 *                               confirmed (see the top of this file).
 *   CASSY_BGG_FORUM_ID          the forum's id, when CASSY_BGG_CREATE_THREADS=on
 */
export function bggWriterFromEnv(
  env: NodeJS.ProcessEnv,
  readSecret: (name: string) => string | null,
  options: Omit<BggWriterOptions, 'threads' | 'mailTo'> = {},
): { writer: BggWriter | null; why: string } {
  if (env.CASSY_BGG_WRITE !== 'on') return { writer: null, why: 'writing to BGG is off (CASSY_BGG_WRITE is not on)' };
  const username = (env.BGG_USERNAME ?? '').trim();
  const password = readSecret('BGG_PASSWORD');
  if (!username || !password) return { writer: null, why: 'CASSY_BGG_WRITE is on, but BGG_USERNAME or BGG_PASSWORD (or BGG_PASSWORD_FILE) is missing' };
  const limits = bggWriteLimitsFromEnv(env);
  if ('problem' in limits) return { writer: null, why: limits.problem };
  const { threads, mailTo } = limits;
  let threadForum: number | null = null;
  if (env.CASSY_BGG_CREATE_THREADS === 'on') {
    const forum = (env.CASSY_BGG_FORUM_ID ?? '').trim();
    if (!/^[1-9]\d*$/.test(forum)) return { writer: null, why: 'CASSY_BGG_CREATE_THREADS is on, but CASSY_BGG_FORUM_ID is not a forum id' };
    threadForum = Number(forum);
  }
  const writer = new BggWriter({ username, password }, { ...options, threads, mailTo, threadForum });
  const notes = [
    threads ? `threads ${[...threads].join(', ')} only` : '',
    mailTo ? `GeekMail to ${mailTo.size} names only` : '',
    threadForum !== null ? `new threads in forum ${threadForum}` : '',
  ].filter(Boolean);
  return { writer, why: `writing to BGG is on${notes.length ? ` (${notes.join('; ')})` : ''}` };
}
