// The API description (src/openapi/document.ts, docs/api/openapi.json).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apiRoutes, buildOpenApi } from '../../src/openapi/document.ts';

/** The committed document, as `npm run openapi` last wrote it. */
const COMMITTED = resolve(import.meta.dirname, '../../../docs/api/openapi.json');

/** "/api/games/:id" as OpenAPI writes it. */
const openApiPath = (url: string) => url.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

describe('docs/api/openapi.json', () => {
  it("has every route in Fastify's route table, and no other (run npm run openapi after adding one)", async () => {
    const doc = JSON.parse(readFileSync(COMMITTED, 'utf8')) as { paths: Record<string, Record<string, unknown>> };
    const routes = (await apiRoutes()).map((r) => `${r.method} ${openApiPath(r.url)}`).sort();
    const documented = Object.entries(doc.paths)
      .flatMap(([path, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${path}`))
      .sort();
    expect(routes.length).toBeGreaterThan(100);
    expect(documented).toEqual(routes);
  });
});

describe('buildOpenApi', () => {
  it('reads every route and shape, and every $ref resolves', async () => {
    const { document, warnings } = await buildOpenApi();
    expect(warnings).toEqual([]);
    const schemas = (document.components as { schemas: Record<string, unknown> }).schemas;
    const refs = new Set<string>();
    const visit = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v === 'object') {
        const ref = (v as { $ref?: unknown }).$ref;
        if (typeof ref === 'string') refs.add(ref);
        Object.values(v).forEach(visit);
      }
    };
    visit(document);
    const missing = [...refs].filter((r) => !(r.replace('#/components/schemas/', '') in schemas));
    expect(missing).toEqual([]);
  });

  it('describes a route from its code: access, ids, body, answer and refusals', async () => {
    const { document } = await buildOpenApi();
    const paths = document.paths as Record<string, Record<string, Record<string, unknown>>>;
    const post = paths['/api/games/{id}/orders']?.post;
    expect(post?.['x-access']).toBe('login');
    expect(post?.['x-procedures']).toContain('order_submit');
    expect(JSON.stringify(post?.requestBody)).toContain('#/components/schemas/OrderRequestInput');
    const responses = post?.responses as Record<string, { description: string }>;
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(['200', '400', '401', '403', '409', '500']));
    expect(responses['409']?.description).toContain('dead');
    const parameters = post?.parameters as { name: string; in: string }[];
    expect(parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'id', in: 'path' }), expect.objectContaining({ name: 'X-Cassy-Request', in: 'header' })]));
    expect(paths['/api/ranks']?.get?.['x-access']).toBe('public');
    expect(paths['/api/admin/users']?.get?.['x-access']).toBe('maxLevel 1');
  });
});
