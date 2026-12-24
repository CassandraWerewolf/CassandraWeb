// Rebuild migration 25: the database refuses an empty player name, or one that
// starts or ends with a space (or a tab or line break), whatever code writes it.
import { afterAll, describe, expect, it } from 'vitest';
import { rootQuery, withFixtures } from './helpers.ts';

describe.runIf(withFixtures)('names', () => {
  afterAll(() => rootQuery("DELETE FROM Users WHERE id BETWEEN 1040 AND 1049"));

  it.each([['Trailing '], [' Leading'], ['Tab\t'], ['\nBreak'], ['  '], ['']])('refuses %j', async (name) => {
    await expect(rootQuery('INSERT INTO Users (id, name) VALUES (1040, ?)', [name])).rejects.toThrow(/chk_Users_name_trimmed/);
  });

  it('takes a name with a space inside, and refuses renaming it to end in one', async () => {
    await rootQuery("INSERT INTO Users (id, name) VALUES (1041, 'Two Words')");
    await expect(rootQuery("UPDATE Users SET name = 'Two Words ' WHERE id = 1041")).rejects.toThrow(/chk_Users_name_trimmed/);
  });
});
