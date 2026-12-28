// The rules every endpoint follows (step 5.1, docs/dev/api.md), without a
// database: every route declares who may call it; procedure refusals answer
// as refusals.ts says, and every SIGNAL code in sql/procedures/ is listed
// there; requests that don't fit their shape answer 400 before anything runs;
// answers keep only the fields their shape names; changes ring the doorbell.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CANNOT_POST_REASONS } from 'cassy-shared/chat';
import { ChatMessage } from 'cassy-shared/api';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { REFUSALS, refusalAnswer } from '../../src/api/refusals.ts';
import type { AvatarRefresher } from '../../src/api/routes/me.ts';
import type { ThreadChecker } from '../../src/bgg/thread.ts';
import type { UserChecker } from '../../src/bgg/user.ts';
import { answer } from '../../src/api/shapes.ts';
import { composeMessage, STORED_MAX_BYTES } from '../../src/chat/rules.ts';
import { ProcConflict, ProcRefusal } from '../../src/db/callProc.ts';
import type { LiveService } from '../../src/live/service.ts';
import { fakeAuth } from '../support/fake-auth.ts';

const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

function app(over: { live?: LiveService | null; refreshAvatar?: AvatarRefresher; checkThread?: ThreadChecker; checkUser?: UserChecker } = {}) {
  return buildApp({ logLevel: 'silent', trustProxy: false }, { auth: fakeAuth(), live: null, ...over });
}

/** The endpoints that need a login (5.1 to 5.5b): [method, address]. */
const ENDPOINTS: [string, string][] = [
  ['GET', '/api/chat/rooms'],
  ['GET', '/api/chat/rooms/5'],
  ['GET', '/api/chat/rooms/5/messages'],
  ['GET', '/api/chat/rooms/5/phases'],
  ['POST', '/api/chat/rooms/5/messages'],
  ['PUT', '/api/chat/rooms/5/read'],
  ['GET', '/api/chat/threads'],
  ['GET', '/api/chat/threads/5/messages'],
  ['PUT', '/api/chat/threads/5/read'],
  ['PUT', '/api/chat/messages/5'],
  ['GET', '/api/chat/messages/5/versions'],
  ['PUT', '/api/chat/messages/5/hidden'],
  ['PUT', '/api/chat/messages/5/reactions'],
  ['PUT', '/api/games/5/chat/read-all'],
  ['GET', '/api/games/5/chat/search?q=wolf'],
  ['GET', '/api/games/5/orders'],
  ['GET', '/api/games/5/orders/history'],
  ['POST', '/api/games/5/orders'],
  ['PUT', '/api/games/5/orders/lock'],
  ['GET', '/api/games/5/orders/log'],
  ['GET', '/api/games/5/orders/setup'],
  ['PUT', '/api/games/5/orders/setup'],
  ['POST', '/api/me/avatar/refresh'],
  ['GET', '/api/front/markers'],
  ['GET', '/api/games?type=all'],
  ['GET', '/api/signups'],
  ['GET', '/api/games/mine'],
  ['GET', '/api/me/games'],
  ['GET', '/api/threads/5'],
  ['GET', '/api/games/5'],
  ['GET', '/api/games/5/seats'],
  ['GET', '/api/games/5/votes'],
  ['GET', '/api/games/5/tally?by=voter'],
  ['GET', '/api/games/5/posts'],
  ['GET', '/api/games/5/timezones'],
  ['GET', '/api/timezones'],
  ['GET', '/api/games/5/chat/rooms'],
  ['GET', '/api/players/by-name/Someone'],
  ['GET', '/api/players/5'],
  ['GET', '/api/players/5/games-played'],
  ['GET', '/api/players/5/games-moderated'],
  ['GET', '/api/players/5/played-with'],
  ['GET', '/api/players/5/profile'],
  ['PUT', '/api/me/profile'],
  ['PUT', '/api/me/password'],
  ['PUT', '/api/games/5/comment'],
  ['PUT', '/api/games/5/moderator-comment'],
  ['GET', '/api/wolfys'],
  ['GET', '/api/wotw'],
  ['POST', '/api/wotw'],
  ['GET', '/api/stats'],
  ['GET', '/api/stats/1'],
  ['POST', '/api/games'],
  ['GET', '/api/games/5/edit'],
  ['POST', '/api/games/5/cancel'],
  ['DELETE', '/api/games/5'],
  ['PUT', '/api/games/5/details'],
  ['PUT', '/api/games/5/dates'],
  ['PUT', '/api/games/5/deadlines'],
  ['PUT', '/api/games/5/status'],
  ['POST', '/api/games/5/close'],
  ['PUT', '/api/games/5/winner'],
  ['PUT', '/api/games/5/moderators'],
  ['POST', '/api/games/5/subthreads'],
  ['DELETE', '/api/games/5/subthreads/6'],
  ['PUT', '/api/games/5/settings'],
  ['PUT', '/api/games/5/vote-counter'],
  ['POST', '/api/games/5/vote-counter/recount'],
  ['POST', '/api/games/5/signup'],
  ['PUT', '/api/games/5/signup/confirm'],
  ['DELETE', '/api/games/5/signup'],
  ['POST', '/api/games/5/signup/post'],
  ['GET', '/api/games/5/geekmail/recipients'],
  ['POST', '/api/games/5/geekmail'],
  ['GET', '/api/me/bgg-password'],
  ['POST', '/api/games/5/seats'],
  ['DELETE', '/api/games/5/seats/7'],
  ['PUT', '/api/games/5/seats/7'],
  ['PUT', '/api/games/5/seats'],
  ['POST', '/api/games/5/roles/assign'],
  ['POST', '/api/games/5/seats/7/replacement'],
  ['DELETE', '/api/games/5/seats/7/replacement'],
  ['POST', '/api/games/5/seats/7/replace'],
  ['POST', '/api/games/5/seats/7/holders'],
  ['DELETE', '/api/games/5/seats/7/holders/latest'],
  ['GET', '/api/games/5/chat/setup'],
  ['POST', '/api/games/5/chat/setup/rooms'],
  ['POST', '/api/games/5/chat/setup/rooms/delete'],
  ['PUT', '/api/games/5/chat/setup/rooms/9'],
  ['PUT', '/api/games/5/chat/setup/rooms/9/lock'],
  ['POST', '/api/games/5/chat/setup/rooms/9/reset'],
  ['POST', '/api/games/5/chat/setup/rooms/9/places'],
  ['PUT', '/api/games/5/chat/setup/rooms/9/places/11'],
  ['DELETE', '/api/games/5/chat/setup/rooms/9/places/11'],
  ['PUT', '/api/games/5/chat/setup/rooms/9/places/11/lock'],
  ['PUT', '/api/games/5/chat/setup/rooms/9/places/11/window'],
  ['POST', '/api/games/5/chat/setup/rooms/9/places/11/reset'],
  ['POST', '/api/games/5/chat/setup/mod-chats'],
  ['POST', '/api/games/5/chat/setup/pair-chats'],
  ['POST', '/api/games/5/chat/broadcast'],
  ['GET', '/api/role-types'],
  ['GET', '/api/games/5/physics'],
  ['PUT', '/api/games/5/physics/settings'],
  ['PUT', '/api/games/5/physics/schedule'],
  ['POST', '/api/games/5/physics/locations'],
  ['PUT', '/api/games/5/physics/locations/9'],
  ['DELETE', '/api/games/5/physics/locations/9'],
  ['POST', '/api/games/5/physics/exits'],
  ['POST', '/api/games/5/physics/exits/all'],
  ['PUT', '/api/games/5/physics/exits/9'],
  ['DELETE', '/api/games/5/physics/exits/9'],
  ['POST', '/api/games/5/physics/templates'],
  ['PUT', '/api/games/5/physics/templates/9'],
  ['DELETE', '/api/games/5/physics/templates/9'],
  ['POST', '/api/games/5/physics/items'],
  ['PUT', '/api/games/5/physics/items/9'],
  ['DELETE', '/api/games/5/physics/items/9'],
  ['PUT', '/api/games/5/physics/seats/7'],
  ['GET', '/api/games/5/physics/export'],
  ['POST', '/api/games/5/physics/import'],
  ['POST', '/api/games/5/physics/copy'],
  ['GET', '/api/discord'],
  ['GET', '/api/me/prefs'],
  ['PUT', '/api/me/prefs'],
  ['GET', '/api/games/5/notes'],
  ['PUT', '/api/games/5/notes/7'],
  ['POST', '/api/me/push/subscriptions'],
  ['GET', '/api/me/push/subscriptions'],
  ['PUT', '/api/me/push/subscriptions/3'],
  ['DELETE', '/api/me/push/subscriptions/3'],
  ['DELETE', '/api/me/push/subscriptions'],
  ['GET', '/api/me/push/settings'],
  ['PUT', '/api/me/push/settings'],
  ['PUT', '/api/me/push/mutes/5'],
  ['DELETE', '/api/me/push/mutes/5'],
  ['POST', '/api/me/push/test'],
];

/** A good new game (POST /api/games). */
const NEW_GAME = {
  title: 'A test game',
  threadId: 123456,
  description: null,
  startsWhenFull: false,
  start: '2027-01-05T00:00:00Z',
  approxLength: 14,
  maxPlayers: 15,
  complexity: 'Medium',
  deadlines: { speed: 'Standard', dusk: '18:00', dawn: '09:00' },
};

const call = (a: ReturnType<typeof app>, method: string, url: string, who?: string, payload?: unknown) =>
  a.inject({
    method: method as 'GET',
    url,
    headers: { ...(method === 'GET' ? {} : JS), ...(who ? { cookie: `who=${who}` } : {}) },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });

describe('who may call', () => {
  it('a route that declares no access rule stops the app from starting', async () => {
    const a = app();
    a.register(async (api) => {
      api.get('/careless', async () => ({}));
    }, { prefix: '/api' });
    await expect(a.ready()).rejects.toThrow('GET /api/careless declares no access rule');
  });

  it.each(ENDPOINTS)('%s %s: 401 logged out, 401 blocked', async (method, url) => {
    const a = app();
    const out = await call(a, method, url);
    expect(out.statusCode).toBe(401);
    expect(out.json()).toEqual({ error: 'logged_out', message: 'Please log in.' });
    const blocked = await call(a, method, url, 'blocked');
    expect(blocked.statusCode).toBe(401);
    expect(blocked.json().error).toBe('blocked');
  });
});

/** The admin pages (5.6): level 1 only. */
const ADMIN_ENDPOINTS: [string, string][] = [
  ['GET', '/api/admin/games'],
  ['GET', '/api/admin/users'],
  ['PUT', '/api/admin/users/5/level'],
  ['GET', '/api/admin/level-changes'],
  ['GET', '/api/admin/vote-nicknames'],
  ['POST', '/api/admin/vote-nicknames'],
  ['DELETE', '/api/admin/vote-nicknames/5'],
];

describe('the admin pages (5.6): level 1 only', () => {
  it.each(ADMIN_ENDPOINTS)('%s %s: 401 logged out and blocked, 403 player and staff', async (method, url) => {
    const a = app();
    expect((await call(a, method, url)).statusCode).toBe(401);
    expect((await call(a, method, url, 'blocked')).json().error).toBe('blocked');
    for (const who of ['player', 'staff']) {
      const res = await call(a, method, url, who, method === 'GET' || method === 'DELETE' ? undefined : {});
      expect(res.statusCode, who).toBe(403);
    }
  });

  it.each([
    ['GET', '/api/admin/users?level=players', undefined],
    ['GET', '/api/admin/users?level=0', undefined],
    ['GET', '/api/admin/users?sort=name', undefined],
    ['GET', '/api/admin/level-changes?limit=501', undefined],
    ['GET', '/api/admin/level-changes?user=0', undefined],
    ['PUT', '/api/admin/users/5/level', {}],
    ['PUT', '/api/admin/users/5/level', { level: 4 }],
    ['PUT', '/api/admin/users/5/level', { level: '1' }],
    ['PUT', '/api/admin/users/5/level', { level: 2, reason: 'x' }],
    ['PUT', '/api/admin/users/x/level', { level: 2 }],
    ['POST', '/api/admin/vote-nicknames', { userId: 5 }],
    ['POST', '/api/admin/vote-nicknames', { userId: 5, nickname: '' }],
    ['POST', '/api/admin/vote-nicknames', { userId: 0, nickname: 'pds' }],
    ['DELETE', '/api/admin/vote-nicknames/x', undefined],
  ])('%s %s %j: 400 before anything is asked of the database', async (method, url, payload) => {
    const res = await call(app(), method, url, 'admin', payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('bad_request');
  });
});

describe('procedure refusals', () => {
  /** Every code a procedure can refuse with: SIGNAL ... MESSAGE_TEXT = '<code>', and chat_post_refusal's reasons. */
  function signalCodes(): Set<string> {
    const dir = resolve(import.meta.dirname, '../../../sql/procedures');
    const codes = new Set<string>(CANNOT_POST_REASONS);
    for (const group of readdirSync(dir)) {
      for (const file of readdirSync(join(dir, group))) {
        for (const m of readFileSync(join(dir, group, file), 'utf8').matchAll(/MESSAGE_TEXT\s*=\s*'([a-z_]+)'/g)) codes.add(m[1]!);
      }
    }
    return codes;
  }

  it('every code in sql/procedures/ has an answer in refusals.ts, and every answer a code', () => {
    const codes = signalCodes();
    expect(codes.size).toBeGreaterThan(30);
    expect([...codes].filter((c) => !(c in REFUSALS)), 'missing from REFUSALS').toEqual([]);
    expect(Object.keys(REFUSALS).filter((c) => !codes.has(c)), 'no procedure uses').toEqual([]);
  });

  it('the words say Cassandra and day kill, never Cassy or lynch', () => {
    for (const { message } of Object.values(REFUSALS)) expect(message).not.toMatch(/cassy|lynch/i);
  });

  it('a route may answer a code its own way', () => {
    expect(refusalAnswer('not_allowed')?.status).toBe(404);
    expect(refusalAnswer('not_allowed', { not_allowed: 403 })?.status).toBe(403);
    expect(refusalAnswer('no_such_code')).toBeNull();
  });

  async function thrown(err: Error, config: object = { public: true }) {
    const a = app();
    a.register(async (api) => {
      api.post('/boom', { config }, async () => {
        throw err;
      });
    }, { prefix: '/api' });
    return call(a, 'POST', '/api/boom');
  }

  it('answers with the status and words of the table', async () => {
    const res = await thrown(new ProcRefusal('chat_post', 'room_locked'));
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'room_locked', message: 'This room is locked.' });
    expect((await thrown(new ProcRefusal('chat_messages', 'not_allowed'))).statusCode).toBe(404);
    expect((await thrown(new ProcRefusal('chat_search', 'not_allowed'), { public: true, refusals: { not_allowed: 403 } })).statusCode).toBe(403);
    expect((await thrown(new ProcRefusal('chat_edit', 'too_late'))).statusCode).toBe(409);
  });

  it('an unknown code, or one only the login code meets, is a 500 that says nothing', async () => {
    for (const code of ['brand_new_code', 'bad_hash']) {
      const res = await thrown(new ProcRefusal('x', code));
      expect(res.statusCode).toBe(500);
      expect(res.json().error).toBe('server_error');
    }
  });

  it('a foreign key conflict is 409', async () => {
    const res = await thrown(new ProcConflict('chat_post', 1452, 'fk'));
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('conflict');
  });
});

describe('requests and answers', () => {
  it.each([
    ['POST', '/api/chat/rooms/5/messages', { text: 5 }],
    ['POST', '/api/chat/rooms/5/messages', { text: 'hi', clientId: 'x'.repeat(65) }],
    ['PUT', '/api/chat/messages/5/reactions', { emoji: 'lol', on: true }],
    ['PUT', '/api/chat/messages/5/reactions', { emoji: '👍👍', on: true }],
    ['PUT', '/api/chat/messages/5/hidden', { hidden: 'yes' }],
    ['PUT', '/api/chat/rooms/5/read', { upTo: -1 }],
    ['GET', '/api/chat/rooms/5/messages?limit=101', undefined],
    ['GET', '/api/chat/rooms/abc/messages', undefined],
    ['GET', '/api/chat/rooms/0', undefined],
    ['GET', '/api/games/5/chat/search?q=a', undefined],
    ['POST', '/api/games/5/orders', { action: 'Kill', target: 3, daykillVictim: true }],
    ['POST', '/api/games/5/orders', {}],
    ['PUT', '/api/games/5/orders/lock', {}],
    ['PUT', '/api/games/5/orders/setup', { seats: [] }],
    ['GET', '/api/games/5/orders/log?day=x', undefined],
    ['POST', '/api/games', { ...NEW_GAME, title: '   ' }],
    ['POST', '/api/games', { ...NEW_GAME, start: null }],
    ['POST', '/api/games', { ...NEW_GAME, start: '2027-01-05 18:00' }],
    ['POST', '/api/games', { ...NEW_GAME, deadlines: { speed: 'Standard', dusk: '25:00', dawn: null } }],
    ['POST', '/api/games', { ...NEW_GAME, deadlines: { speed: 'Fast', dayMinutes: 0, nightMinutes: 60 } }],
    ['POST', '/api/games', { ...NEW_GAME, extra: 1 }],
    ['PUT', '/api/games/5/details', {}],
    ['PUT', '/api/games/5/details', { maxPlayers: 0 }],
    ['PUT', '/api/games/5/status', { status: 'Sub-Thread', phase: 'day', day: 1 }],
    ['PUT', '/api/games/5/status', { status: 'Finished', phase: 'dusk', day: 1 }],
    ['PUT', '/api/games/5/winner', { winner: 'Wolves' }],
    ['PUT', '/api/games/5/moderators', { userIds: [] }],
    ['PUT', '/api/games/5/settings', { aliasDisplay: 'Some', voteByAlias: false, physByAlias: false, missingHours: null, dawnChatReset: false }],
    ['PUT', '/api/games/5/settings', { aliasDisplay: 'None', voteByAlias: false, physByAlias: false, missingHours: 0, dawnChatReset: false }],
    ['PUT', '/api/games/5/vote-counter', { mode: 'on', nightfall: true, noKill: true }],
    ['POST', '/api/games/abc/vote-counter/recount', {}],
    ['POST', '/api/games/0/vote-counter/recount', {}],
    ['POST', '/api/games/5/subthreads', { threadId: -3 }],
    ['POST', '/api/games/5/seats', {}],
    ['POST', '/api/games/5/seats', { name: '   ' }],
    ['POST', '/api/games/5/seats', { name: 'x'.repeat(51) }],
    ['POST', '/api/games/5/seats', { userId: 3, name: 'Both' }],
    ['PUT', '/api/games/5/seats/7', {}],
    ['PUT', '/api/games/5/seats/7', { aliasColor: 'red' }],
    ['PUT', '/api/games/5/seats/7', { team: 'Wolves' }],
    ['PUT', '/api/games/5/seats/7', { deathPhase: 'Dawn' }],
    ['PUT', '/api/games/5/seats/7', { deathDay: -1 }],
    ['PUT', '/api/games/5/seats/7', { roleName: 'x'.repeat(101) }],
    ['PUT', '/api/games/5/seats/7', { seat: 8, roleName: 'Seer' }],
    ['PUT', '/api/games/5/seats', { seats: [] }],
    ['PUT', '/api/games/5/seats', { seats: [{ seat: 7 }] }],
    ['POST', '/api/games/5/roles/assign', { roles: [] }],
    ['POST', '/api/games/5/roles/assign', { roles: [{ name: ' ', hidden: false }] }],
    ['POST', '/api/games/5/seats/7/holders', { userId: 3, period: 'day', number: 2 }],
    ['POST', '/api/games/5/seats/7/holders', { userId: 3, period: 'Day' }],
    ['POST', '/api/games/5/chat/setup/rooms', { name: 'x'.repeat(101) }],
    ['POST', '/api/games/5/chat/setup/rooms', { name: 'Wolves', maxPosts: 10000 }],
    ['POST', '/api/games/5/chat/setup/rooms', { name: 'Wolves', members: [{ seat: 3, user: 4 }] }],
    ['POST', '/api/games/5/chat/setup/rooms', { name: 'Wolves', members: [{ seat: 3, color: 'reddish' }] }],
    ['POST', '/api/games/5/chat/setup/rooms', { name: 'Wolves', members: [{ seat: 3, alias: 'x'.repeat(51) }] }],
    ['POST', '/api/games/5/chat/setup/rooms/delete', { rooms: [] }],
    ['PUT', '/api/games/5/chat/setup/rooms/9', { name: 'Wolves', extra: 1 }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/lock', { lock: 'Closed' }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/lock', {}],
    ['POST', '/api/games/5/chat/setup/rooms/9/places', {}],
    ['POST', '/api/games/5/chat/setup/rooms/9/places', { seat: 3, maxPosts: -1 }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/places/11', { color: '#12345' }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/places/11', { color: 'green' }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/places/11', { color: '3366cc' }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/places/11', { hidden: 'yes' }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/places/11/lock', { lock: 'on' }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/places/11/window', { mode: 'set', open: 'tomorrow', close: null }],
    ['PUT', '/api/games/5/chat/setup/rooms/9/places/11/window', { mode: 'flip' }],
    ['POST', '/api/games/5/chat/setup/mod-chats', { playerColor: 'not a color' }],
    ['POST', '/api/games/5/chat/setup/pair-chats', { roomMaxPosts: 1.5 }],
    ['POST', '/api/games/5/chat/setup/mod-chats', { kind: 'automod' }],
    ['PUT', '/api/games/5/physics/settings', { moveLimit: 256, itemLimit: null, resetMoves: 'none' }],
    ['PUT', '/api/games/5/physics/settings', { moveLimit: 1, itemLimit: null, resetMoves: 'noon' }],
    ['PUT', '/api/games/5/physics/schedule', { items: { frequency: '7daily', minute: 0 }, movement: null }],
    ['PUT', '/api/games/5/physics/schedule', { items: { frequency: 'hourly', minute: 0, hour: 3 }, movement: null }],
    ['PUT', '/api/games/5/physics/schedule', { items: { frequency: 'weekly', minute: 0 }, movement: null }],
    ['PUT', '/api/games/5/physics/schedule', { items: null, movement: { frequency: 'hourly', minute: 60 } }],
    ['POST', '/api/games/5/physics/locations', { name: 'x'.repeat(61) }],
    ['POST', '/api/games/5/physics/locations', { room: 'old' }],
    ['POST', '/api/games/5/physics/locations', { visibility: 'Partial' }],
    ['POST', '/api/games/5/physics/locations', { links: [] }],
    ['POST', '/api/games/5/physics/exits', { links: [{ from: 1, to: 2 }, { from: 1, to: 3 }] }],
    ['POST', '/api/games/5/physics/exits', { links: [{ from: 1 }] }],
    ['POST', '/api/games/5/physics/templates', { mobility: 'rolling' }],
    ['POST', '/api/games/5/physics/templates', { roomColor: 'red' }],
    ['POST', '/api/games/5/physics/items', { owner: { seat: 3, location: 4 } }],
    ['POST', '/api/games/5/physics/items', { owner: { player: 3 } }],
    ['POST', '/api/games/5/physics/items', { roomAlias: 'x'.repeat(51) }],
    ['PUT', '/api/games/5/physics/seats/7', { moves: -1 }],
    ['PUT', '/api/games/5/physics/seats/7', { location: 'here' }],
    ['POST', '/api/games/5/physics/import', { format: 'cassandra-physics', version: 2 }],
    ['POST', '/api/games/5/physics/import', { format: 'xml', version: 1 }],
    ['POST', '/api/games/5/physics/import', { format: 'cassandra-physics', version: 1, locations: [{ key: 1 }] }],
    ['POST', '/api/games/5/physics/copy', { fromGame: 'five' }],
    ['POST', '/api/games/5/chat/broadcast', { text: 'Dawn', rooms: 'all' }],
    ['POST', '/api/games/5/chat/broadcast', { text: 'Dawn', clientId: 'x'.repeat(49), rooms: 'all' }],
    ['POST', '/api/games/5/chat/broadcast', { text: 'Dawn', clientId: 'b1', rooms: [] }],
    ['PUT', '/api/me/prefs', {}],
    ['PUT', '/api/me/prefs', { version: 2 }],
    ['PUT', '/api/me/prefs', { version: 1, footer: { hidden: 'all' } }],
    ['PUT', '/api/me/prefs', { version: 1, tables: { sortBy: { 'front.x': [{ key: 'title', order: 'up' }] } } }],
    ['PUT', '/api/games/5/notes/7', {}],
    ['PUT', '/api/games/5/notes/7', { text: 5 }],
    ['PUT', '/api/games/5/notes/7', { text: 'x'.repeat(2001) }],
    ['PUT', '/api/games/5/notes/seat', { text: 'hi' }],
    // Web Push: an address that isn't a push service's never reaches the database.
    ['POST', '/api/me/push/subscriptions', { endpoint: 'https://10.0.0.1/x', keys: { p256dh: 'a', auth: 'b' }, app: 'desktop' }],
    ['POST', '/api/me/push/subscriptions', { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'a', auth: 'b' }, app: 'desktop' }],
    ['POST', '/api/me/push/subscriptions', { endpoint: 'https://fcm.googleapis.com/x', app: 'desktop' }],
    ['PUT', '/api/me/push/subscriptions/3', { kinds: { messages: true } }],
    ['PUT', '/api/me/push/settings', {}],
    ['DELETE', '/api/me/push/subscriptions', {}],
    ['POST', '/api/me/push/test', { id: 'all' }],
    // Writing to BGG as yourself: the text and the password fields.
    ['POST', '/api/games/5/signup/post', {}],
    ['POST', '/api/games/5/signup/post', { message: '   ' }],
    ['POST', '/api/games/5/signup/post', { message: 'x'.repeat(5001) }],
    ['POST', '/api/games/5/signup/post', { message: 'hi', bggPassword: '' }],
    ['POST', '/api/games/5/signup/post', { message: 'hi', extra: 1 }],
    ['GET', '/api/games/5/geekmail/recipients?alive=yes', undefined],
    ['POST', '/api/games/5/geekmail', { subject: 'Hi', message: 'Day 2' }],
    ['POST', '/api/games/5/geekmail', { subject: '', message: 'Day 2', aliveOnly: false }],
    ['POST', '/api/games/5/geekmail', { subject: 'x'.repeat(101), message: 'Day 2', aliveOnly: false }],
    ['POST', '/api/games/5/geekmail', { subject: 'Hi', message: 'x'.repeat(10001), aliveOnly: false }],
    ['POST', '/api/games/5/geekmail', { subject: 'Hi', message: 'Day 2', aliveOnly: false, to: ['Someone'] }],
  ])('%s %s %j: 400 before anything is asked of the database', async (method, url, payload) => {
    const res = await call(app(), method, url, 'player', payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('bad_request');
  });

  it('every answer is data only: no-store, nosniff, a policy that lets nothing run', async () => {
    for (const res of [await call(app(), 'GET', '/api/nothing-here'), await call(app(), 'GET', '/api/me/prefs')]) {
      expect(res.headers['content-type']).toMatch(/^application\/json/);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    }
  });

  it('no endpoint wraps JSON in a script (JSONP): a callback parameter is just ignored or refused', async () => {
    const res = await call(app(), 'GET', '/api/nothing-here?callback=alert');
    expect(res.body.startsWith('{')).toBe(true);
    expect(res.body).not.toContain('alert(');
  });

  it('an answer keeps only what its shape names', () => {
    const row = {
      id: 1,
      postTime: '2026-01-01T00:00:00.000Z',
      message: 'hi',
      sender: 'player',
      authorName: 'A',
      authorColor: '#000000',
      avatar: null,
      hidden: false,
      editedAt: null,
      versionsAvailable: false,
      replyTo: { id: 2, available: true, authorName: 'B', message: 'q', role: 'Wolf' },
      replyCount: 0,
      lastReplyAt: null,
      reactions: [],
      mentionsMe: false,
      role: 'Wolf',
      userId: 42,
    };
    const sent = answer(ChatMessage, row as never);
    expect(sent).not.toHaveProperty('role');
    expect(sent).not.toHaveProperty('userId');
    expect(sent.replyTo).not.toHaveProperty('role');
  });
});

describe('composing a message', () => {
  it('formats, cleans (links kept) and marks mentions of the given names', () => {
    const m = composeMessage('**hi** @Wolf 12 <script>x</script><a href="https://x.org">x</a> @Ghost', ['Wolf 1', 'Wolf 12']);
    expect(m).toEqual({
      html: '<b>hi</b> <span class="mention">@Wolf 12</span> <a href="https://x.org">x</a> @Ghost',
      mentions: ['Wolf 12'],
    });
  });

  it('refuses a message too big to store', () => {
    expect(composeMessage('é'.repeat(STORED_MAX_BYTES / 2), [])).not.toBeNull();
    expect(composeMessage('é'.repeat(STORED_MAX_BYTES / 2 + 1), [])).toBeNull();
  });
});

describe('the doorbell', () => {
  function fakeLive() {
    const rang: number[] = [];
    const live = { ring: () => rang.push(1), start: async () => {}, close: async () => {} } as unknown as LiveService;
    return { live, rang };
  }

  it('rings after a change that went through, not after a read or a refusal', async () => {
    const { live, rang } = fakeLive();
    const a = app({ live });
    a.register(async (api) => {
      api.post('/ok', { config: { public: true } }, async () => ({}));
      api.get('/read', { config: { public: true } }, async () => ({}));
      api.post('/no', { config: { public: true } }, async () => {
        throw new ProcRefusal('chat_post', 'room_locked');
      });
    }, { prefix: '/api' });
    await call(a, 'GET', '/api/read');
    await call(a, 'POST', '/api/no');
    expect(rang).toEqual([]);
    await call(a, 'POST', '/api/ok');
    expect(rang).toEqual([1]);
  });
});

describe('POST /api/me/avatar/refresh', () => {
  it('refreshes, then asks you to wait a minute', async () => {
    const seen: number[] = [];
    const a = app({
      refreshAvatar: async (auth) => {
        seen.push(auth.user!.id);
        return { result: 'updated', file: '3-135556.webp' };
      },
    });
    const first = await call(a, 'POST', '/api/me/avatar/refresh', 'player');
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ status: 'updated', avatar: '/avatars/3-135556.webp', message: 'Your avatar was updated from BGG.' });
    const again = await call(a, 'POST', '/api/me/avatar/refresh', 'player');
    expect(again.statusCode).toBe(429);
    expect(again.json().error).toBe('wait');
    expect(Number(again.headers['retry-after'])).toBeGreaterThan(55);
    expect((await call(a, 'POST', '/api/me/avatar/refresh', 'admin')).statusCode).toBe(200);
    expect(seen).toEqual([3, 1]);
  });

  it('none and errors', async () => {
    const none = app({ refreshAvatar: async () => ({ result: 'none', file: null }) });
    expect((await call(none, 'POST', '/api/me/avatar/refresh', 'player')).json()).toMatchObject({ status: 'none', avatar: null });
    const gone = app({ refreshAvatar: async () => ({ result: 'deleted', file: '3-135556.webp' }) });
    expect((await call(gone, 'POST', '/api/me/avatar/refresh', 'player')).json()).toEqual({
      status: 'deleted',
      avatar: '/avatars/3-135556.webp',
      message: "BGG has no account with your name any more, so your avatar can't be refreshed. The last one stays.",
    });
    const broken = app({ refreshAvatar: async () => ({ result: 'error', file: null }) });
    const res = await call(broken, 'POST', '/api/me/avatar/refresh', 'player');
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toBe('bgg_error');
  });
});

describe('BGG thread check (step 5.5a)', () => {
  const checker = (result: 'found' | 'missing' | 'unknown', asked: number[] = []): ThreadChecker => async (id) => {
    asked.push(id);
    return result;
  };

  it.each([
    ['POST', '/api/games', NEW_GAME],
    ['PUT', '/api/games/5/details', { threadId: 123456 }],
    ['POST', '/api/games/5/subthreads', { threadId: 123456 }],
  ])('%s %s: a thread BGG doesn\'t have is 400, BGG not answering 502, and nothing is saved', async (method, url, payload) => {
    const asked: number[] = [];
    const missing = await call(app({ checkThread: checker('missing', asked) }), method, url, 'player', payload);
    expect(missing.statusCode).toBe(400);
    expect(missing.json()).toEqual({ error: 'bad_thread', message: "There's no BGG thread with that number." });
    const down = await call(app({ checkThread: checker('unknown', asked) }), method, url, 'player', payload);
    expect(down.statusCode).toBe(502);
    expect(down.json().error).toBe('bgg_error');
    expect(asked).toEqual([123456, 123456]);
  });

  it('a change that names no thread asks BGG nothing', async () => {
    const asked: number[] = [];
    const a = app({ checkThread: checker('missing', asked) });
    // No database in these tests: the call fails after the check would have run.
    await call(a, 'PUT', '/api/games/5/details', 'player', { title: 'New' });
    expect(asked).toEqual([]);
  });
});
