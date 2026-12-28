// The one way the web site (and, from phase 8, the mobile app) calls the API.
// The browser sends the login cookie itself; every call that changes
// something carries "X-Cassy-Request: 1", the API's cross-site check. Answers
// are checked against their shape in src/api, so a server and app that
// disagree fail loudly instead of showing wrong data.

import type { z } from 'zod';
import { ApiErrorBody } from '../api/errors.ts';

/** Where the API lives: the same site as the app. */
export const API_BASE = '/api/';

/** Any failed call: the HTTP status (0: no answer), the API's code and a sentence for people. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** From Retry-After (too many logins): seconds to wait, or null. */
  readonly retryAfter: number | null;

  constructor(status: number, code: string, message: string, retryAfter: number | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/** Why a login ended while the app was open. */
export type LoginEnded = { reason: 'logged_out' | 'blocked'; message: string };

let loginEnded: (ended: LoginEnded) => void = () => {};

/** Called when the API says your login has ended (it expired, you logged out elsewhere, or you were blocked). */
export function onLoginEnded(handler: (ended: LoginEnded) => void): void {
  loginEnded = handler;
}

/** The HTTP methods the API uses. */
export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** Options for {@link apiCall}. */
export interface CallOptions {
  /** A 401 "logged_out" is an ordinary answer here (GET /api/me): don't announce it. */
  loggedOutIsAnswer?: boolean;
}

const UNREACHABLE = "Couldn't reach Cassandra. Check your connection and try again.";
const UNEXPECTED = 'Cassandra sent something unexpected. Please reload the page.';

/** Calls the API. `answer` checks a JSON answer; null means the answer has no body (204). */
export async function apiCall<S extends z.ZodType>(method: Method, path: string, body: unknown, answer: S, options?: CallOptions): Promise<z.infer<S>>;
export async function apiCall(method: Method, path: string, body: unknown, answer: null, options?: CallOptions): Promise<void>;
export async function apiCall(method: Method, path: string, body: unknown, answer: z.ZodType | null, options: CallOptions = {}): Promise<unknown> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-Cassy-Request'] = '1';
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'network', UNREACHABLE);
  }

  let data: unknown = undefined;
  const text = await res.text().catch(() => '');
  if (text !== '') {
    try {
      data = JSON.parse(text);
    } catch {
      // Not JSON: a proxy's or server's error page. Handled below by the status.
    }
  }

  if (res.ok) {
    if (answer === null) return undefined;
    const parsed = answer.safeParse(data);
    if (!parsed.success) throw new ApiError(res.status, 'bad_answer', UNEXPECTED);
    return parsed.data;
  }

  const error = ApiErrorBody.safeParse(data);
  const code = error.success ? error.data.error : res.status === 401 ? 'logged_out' : 'server_error';
  const message = error.success ? error.data.message : `Something went wrong (${res.status}). Please try again.`;
  const wait = Number(res.headers.get('Retry-After'));
  if (res.status === 401 && (code === 'blocked' || (code === 'logged_out' && !options.loggedOutIsAnswer))) {
    loginEnded({ reason: code, message });
  }
  throw new ApiError(res.status, code, message, Number.isFinite(wait) && wait > 0 ? wait : null);
}
