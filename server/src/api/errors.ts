// The error body every endpoint uses: {"error": "<code>", "message": "<for people>"}
// (shared/src/api/errors.ts).
import type { ApiErrorBody } from 'cassy-shared/api';

/**
 * Builds an error answer's body.
 * @param error - A short snake_case code the apps can act on.
 * @param message - A sentence to show the player.
 */
export function apiError(error: string, message: string): ApiErrorBody {
  return { error, message };
}
