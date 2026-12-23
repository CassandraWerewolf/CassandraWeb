// Every error answer: {"error": "<code>", "message": "<for people>"}.
import { z } from 'zod';

export const ApiErrorBody = z.object({
  /** A short snake_case code the apps can act on (logged_out, throttled, …). */
  error: z.string(),
  /** A sentence to show the player. */
  message: z.string(),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
