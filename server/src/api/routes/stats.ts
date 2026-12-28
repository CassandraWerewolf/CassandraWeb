// Fun Statistics (step 5.4b; shapes and the list: cassy-shared/api stats.ts).
// Logged in, as the old page. Every stat is worked out ahead of time, so
// these only read: nobody can make the database run a slow stat on demand.

import type { FastifyInstance } from 'fastify';
import { StatQuery, StatResult, Stats } from 'cassy-shared/api';
import { statResult, statsPage } from '../../stats/pages.ts';
import { answer, idParam, query } from '../shapes.ts';

const login = { config: { login: true } } as const;

/**
 * Registers GET /api/stats and GET /api/stats/:id (Fun Statistics). Logged in only.
 * @param api - The Fastify app; routes are registered under /api.
 */
export function statRoutes(api: FastifyInstance): void {
  api.get('/stats', login, async (req) => answer(Stats, await statsPage(req.auth)));

  api.get('/stats/:id', login, async (req) => {
    const id = idParam(req, 'id');
    const q = query(req, StatQuery, 'top is 10, 25, 50 or all.');
    return answer(StatResult, await statResult(req.auth, id, q.top));
  });
}
