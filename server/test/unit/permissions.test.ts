// The parts of src/permissions.ts that need no database: ids from the
// browser, and refusals becoming 403 answers.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { PermissionDenied, permId } from '../../src/permissions.ts';
import { fakeAuth } from '../support/fake-auth.ts';

describe('permId (an id sent by the browser)', () => {
  it.each([
    ['501', 501],
    ['0501', 501],
    [501, 501],
    ['4294967295', 4_294_967_295],
    ['4294967296', 0],
    ['12345678901', 0],
    ['0', 0],
    [0, 0],
    [-5, 0],
    [1.5, 0],
    ['', 0],
    [' 501', 0],
    ['501x', 0],
    ['-501', 0],
    ['5e2', 0],
    [null, 0],
    [undefined, 0],
    [[501], 0],
  ])('%o → %s', (raw, id) => {
    expect(permId(raw)).toBe(id);
  });
});

describe('a refusal', () => {
  it("is a 403 forbidden with the rule's message", async () => {
    const app = buildApp({ logLevel: 'silent', trustProxy: false }, { auth: fakeAuth() });
    app.get('/test-refusal', async () => {
      throw new PermissionDenied('You must be a moderator of this game to do that.');
    });
    const res = await app.inject({ method: 'GET', url: '/test-refusal' });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'forbidden', message: 'You must be a moderator of this game to do that.' });
  });
});
