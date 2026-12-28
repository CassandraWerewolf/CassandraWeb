// GET /api/health against the database (src/api/app.ts, health_ping).
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { useCallProc } from './helpers.ts';

useCallProc();

describe('GET /api/health', () => {
  it('reaches the database as cassy_guest', async () => {
    const app = buildApp({ logLevel: 'silent', trustProxy: false });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ status: string; db_time: string }>();
    expect(body.status).toBe('ok');
    // The database's NOW(), converted from US Central: within a minute of now.
    expect(Math.abs(Date.parse(body.db_time) - Date.now())).toBeLessThan(60_000);
    await app.close();
  });
});
