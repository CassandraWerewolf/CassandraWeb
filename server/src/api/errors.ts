// The error body every endpoint uses: {"error": "<code>", "message": "<for people>"}
// (shared/src/api/errors.ts).
import type { ApiErrorBody } from 'cassy-shared/api';

export function apiError(error: string, message: string): ApiErrorBody {
  return { error, message };
}
