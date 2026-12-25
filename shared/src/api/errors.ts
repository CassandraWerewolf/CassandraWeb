// Every error answer: {"error": "<code>", "message": "<for people>"}.
import { z } from 'zod';

/**
 * The body of every error answer from the API: a code for the apps and a sentence for people.
 * @see shared/src/client/http.ts, which turns it into an ApiError.
 */
export const ApiErrorBody = z.object({
  /** A short snake_case code the apps can act on (logged_out, throttled, …). */
  error: z.string(),
  /** A sentence to show the player. */
  message: z.string(),
});
/** An error answer's body: `{error, message}`. */
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
