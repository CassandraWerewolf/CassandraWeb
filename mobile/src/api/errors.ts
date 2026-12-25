import type { ApiErrorReason } from './types'

/**
 * A refusal or failure from the API: the HTTP status (0 when the server couldn't be
 * reached), the API's error, and its message for people. `detail` is the API's
 * finer reason when it sends one, e.g. 'room_locked' for a chat post or 'locked'
 * for a game order.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: ApiErrorReason,
    message: string,
    readonly detail: string | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** Whether an error is the API saying you're not logged in. */
export const isLoggedOut = (e: unknown): boolean => e instanceof ApiError && e.reason === 'logged_out'
