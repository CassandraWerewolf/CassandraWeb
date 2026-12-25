// Player notes are kept with the account and read only by their writer (step
// 7.0). The game page shows them from step 7.2; here the browser's own logged-in
// requests save and read them.
import { expect, test } from '@playwright/test';
import { ACTION_HEADERS, logIn, USERS } from './helpers';

// fixtures.sql: game 740, PnB's seat 74002.
const NOTES = '/api/games/740/notes';

test('a note shows to its writer in another browser, and to nobody else', async ({ browser }) => {
  const writer = await (await browser.newContext()).newPage();
  await writer.goto('/');
  await logIn(writer, USERS.a);
  const put = await writer.request.put(`${NOTES}/74002`, { headers: ACTION_HEADERS, data: { text: 'claimed seer on day 1' } });
  expect(put.status()).toBe(200);

  const again = await (await browser.newContext()).newPage();
  await again.goto('/');
  await logIn(again, USERS.a);
  expect(await (await again.request.get(NOTES)).json()).toMatchObject([{ seatId: 74002, note: 'claimed seer on day 1' }]);

  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await logIn(other, USERS.b);
  expect(await (await other.request.get(NOTES)).json()).toEqual([]);

  const loggedOut = await (await browser.newContext()).newPage();
  await loggedOut.goto('/');
  expect((await loggedOut.request.get(NOTES)).status()).toBe(401);
});
