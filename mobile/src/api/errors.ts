import type { ApiErrorReason } from './types'

/** A refusal from the API, with the HTTP status and a reason the app can act on. */
export class ApiError extends Error {
  constructor(
    readonly status: 401 | 403,
    readonly reason: ApiErrorReason,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export const isLoggedOut = (e: unknown): boolean => e instanceof ApiError && e.reason === 'logged_out'
