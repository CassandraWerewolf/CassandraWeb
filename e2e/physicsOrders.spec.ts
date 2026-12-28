// The physics order screens on the real API (step 5b): a player gives a move order, a
// pick-up and a pass in the chat page's Game Orders tab, and the game's moderator sees
// all three waiting on the physics page's Orders tab.
import { expect, test } from '@playwright/test';
import { logIn, USERS } from './helpers';

// fixtures.sql: game 744 (thread 1744), In Progress, moderated by PnMod, no schedule (orders
// wait for the moderator). PnA and PnB stand in Pn hall; Pn door leads to Pn yard; Pn lamp
// lies in the hall; PnA holds Pn note (non-physical).
const CHAT_PAGE = '/game/1744/chat';
const PHYSICS_PAGE = '/game/1744/physics';

test('a player gives physics orders, and the moderator sees them waiting', async ({ browser }) => {
  const player = await (await browser.newContext()).newPage();
  await player.goto('/');
  await logIn(player, USERS.a);
  await player.goto(CHAT_PAGE);
  // A current player's side column opens on Game Orders; physics comes after the game orders.
  await expect(player.getByText('You are in Pn hall.')).toBeVisible();
  await expect(player.getByText('A drafty hall.')).toBeVisible();
  await expect(player.getByText('Move orders: when the moderator carries them out')).toBeVisible();

  await player.getByLabel('Exit to move through').selectOption({ label: 'Pn door' });
  await player.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(player.getByText('Your move order is in.')).toBeVisible();
  await expect(player.getByText('Your move order: through Pn door')).toBeVisible();
  // The same exit can't be sent again.
  await expect(player.getByRole('button', { name: 'Submit', exact: true })).toBeDisabled();

  await player.getByRole('button', { name: 'Pick up' }).click();
  await expect(player.getByText('Your pick-up order is in.')).toBeVisible();
  await expect(player.getByText('pick-up ordered')).toBeVisible();

  await player.getByLabel('Pass Pn note to').selectOption({ label: USERS.b });
  await player.getByRole('button', { name: 'Submit item orders' }).click();
  await expect(player.getByText('Your item orders are in.')).toBeVisible();
  await expect(player.getByText('(ordered)')).toBeVisible();

  const mod = await (await browser.newContext()).newPage();
  await mod.goto('/');
  await logIn(mod, USERS.mod);
  await mod.goto(PHYSICS_PAGE);
  await mod.getByRole('tab', { name: 'Orders', exact: true }).click();
  const move = mod.getByRole('row', { name: /Move through Pn door/ });
  await expect(move).toContainText(USERS.a);
  await expect(move).toContainText('Waiting');
  await expect(mod.getByRole('row', { name: /Pick up Pn lamp/ })).toContainText('Waiting');
  await expect(mod.getByRole('row', { name: /Pass Pn note to PnB/ })).toContainText('Waiting');
});
