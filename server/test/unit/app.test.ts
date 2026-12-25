// The Fastify app (src/api/app.ts), with a stand-in for the database.
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import type { callProc } from '../../src/db/callProc.ts';
import { fakeAuth } from '../support/fake-auth.ts';

function appWith(fake: (name: string) => Promise<unknown[]>) {
  const lines: string[] = [];
  const logStream = new Writable({
    write(chunk: Buffer, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const app = buildApp(
    { logLevel: 'info', trustProxy: false, logStream },
    { callProc: ((_account: string, name: string) => fake(name)) as typeof callProc, auth: fakeAuth() },
  );
  return { app, lines };
}

describe('GET /api/health', () => {
  it('answers ok with the database time', async () => {
    const { app } = appWith(async () => [{ db_time: '2026-12-23T19:00:00Z' }]);
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', db_time: '2026-12-23T19:00:00Z' });
  });

  it('answers 503 when the database does not', async () => {
    const { app, lines } = appWith(async () => {
      throw new Error('connect ECONNREFUSED');
    });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: 'db_unavailable', message: 'The database is not answering.' });
    expect(lines.join('')).toContain('health check: the database did not answer');
  });
});

describe('every answer is JSON', () => {
  it('an unknown address is a JSON 404', async () => {
    const { app } = appWith(async () => []);
    const res = await app.inject({ method: 'GET', url: '/api/nothing-here' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual({ error: 'not_found', message: 'There is nothing at this address.' });
  });
});

describe('the request log', () => {
  it('records the request but never its cookies', async () => {
    const { app, lines } = appWith(async () => [{ db_time: null }]);
    await app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { cookie: '__Host-cassy_auth=0123456789abcdef.secret-validator' },
      // Not the container's own health check (127.0.0.1), which gets no log line.
      remoteAddress: '10.251.0.7',
    });
    const log = lines.join('');
    expect(log).toContain('/api/health');
    expect(log).not.toContain('secret-validator');
    expect(log).not.toContain('cassy_auth');
  });
});
