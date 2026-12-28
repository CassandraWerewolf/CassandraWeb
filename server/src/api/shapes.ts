// Requests in, answers out, through their shapes (cassy-shared/api).
//
// Requests: a body, query or id that doesn't fit its shape answers 400
// bad_request before anything runs.
//
// Answers: every route sends its answer through answer(), which keeps only
// the fields the shape names (zod objects drop the rest). So a column a
// procedure starts returning can't reach a browser until a shape names it:
// the secrets (roles, hidden text) are guarded a second time, after SQL.

import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';

/** A request that doesn't fit its shape: the error handler answers 400 with this message. */
export class BadRequest extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BadRequest';
  }
}

/** The JSON body, checked; 400 with `message` if it doesn't fit. */
export function body<S extends z.ZodType>(req: FastifyRequest, shape: S, message: string): z.output<S> {
  const parsed = shape.safeParse(req.body ?? {});
  if (!parsed.success) throw new BadRequest(message);
  return parsed.data;
}

/** The query string, checked; 400 with `message` if it doesn't fit. */
export function query<S extends z.ZodType>(req: FastifyRequest, shape: S, message: string): z.output<S> {
  const parsed = shape.safeParse(req.query ?? {});
  if (!parsed.success) throw new BadRequest(message);
  return parsed.data;
}

const ID = /^[1-9][0-9]{0,9}$/;

/** A positive id from the address (`:room`, `:id`); 400 if it isn't one. */
export function idParam(req: FastifyRequest, name: string): number {
  const value = (req.params as Record<string, string | undefined>)[name];
  if (value === undefined || !ID.test(value) || Number(value) > 4_294_967_295) {
    throw new BadRequest(`The address needs a number for ${name}.`);
  }
  return Number(value);
}

/** The answer, keeping only what `shape` names. A value that doesn't fit is a server bug (500). */
export function answer<S extends z.ZodType>(shape: S, value: z.input<S>): z.output<S> {
  return shape.parse(value);
}
