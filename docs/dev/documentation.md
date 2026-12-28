# Documentation comments

Every new or changed
`.ts` file and every new or changed SQL routine carries the comments below,
in the same commit as the code. They are what VS Code's hover and
autocomplete show, and what DBeaver shows for a routine.

Write them in plain, short sentences and US English (color, canceled,
behavior). Player-facing words say "Cassandra" and "day kill".

The checks enforce the minimum: `npm run lint` (ESLint with
eslint-plugin-jsdoc, `eslint.config.js`; root `npm test` runs it first) fails
on an exported function, class, interface, type alias, enum or const with no
TSDoc block, and on a block that isn't well-formed TSDoc (a `@param` that
names no parameter or skips one, a missing ` - `, a `{type}`, an unknown tag),
and the procedure file check (`server/src/db/procedure-files.ts`,
used by the deploy step and its unit test) refuses a routine without the full
header or the `COMMENT` characteristic.

## TypeScript: TSDoc

- A `/** … */` block above every exported function, const, class, interface,
  type alias and enum, and above any local helper or field whose meaning
  isn't obvious from its name.
- `@param name - meaning`, with no `{type}` (TypeScript already knows it).
  Add `@returns`, `@throws`, `@remarks`, `@example` and `@see` where they
  help; leave out what only repeats the name.
- A zod shape and the type inferred from it each get their own block (VS Code
  shows one or the other, depending on which one is used). No `.describe()`.
- Tests need no blocks for each `it()`; helpers under `test/support` do.

```ts
/** One past order, as the order history lists it. */
export const PastOrder = z.object({
  /** The order's target, or null for a canceled order. */
  target: z.string().nullable(),
  /** True when the player canceled the order. */
  canceled: z.boolean(),
});
/** One past order, as the order history lists it. */
export type PastOrder = z.infer<typeof PastOrder>;

/**
 * Whether a user may read a game's chat room.
 *
 * @param userId - The logged-in user, or null for a guest.
 * @param roomId - The room to check.
 * @returns True when the room is theirs to read.
 * @throws When the database is unreachable.
 */
export async function canReadRoom(userId: number | null, roomId: number): Promise<boolean> {
```

## SQL: header and COMMENT

Each routine file starts with a header of `--` lines: the summary (`name:
what it does`), then `Access:`, `Called by:`, `Parameters:`, `Returns:` and
`Errors:`. Name every parameter, and every error code the routine raises
itself (`SIGNAL … MESSAGE_TEXT = 'code'`). Write `none` rather than leaving
a line out.

- **Summary:** the first paragraph, up to the first empty `--` line. Notes
  that don't belong in the summary go below the header lines.
- **`Called by:`** names every routine that calls this one (a pattern such
  as `stat_<id>` may stand for a numbered family), and for a routine the
  server calls, the endpoint or job. A file named there is a path from the
  repository root (`server/src/api/routes/chat.ts`); old-site files go in
  `(inventory: …)`.
- **`Errors:`** lists the codes the routine raises itself. Codes a helper
  raises may be mentioned too, in words.

The `CREATE` statement repeats the summary as MariaDB's `COMMENT`
characteristic, next to `SQL SECURITY DEFINER`: the same text on one line,
its first letter as a capital, any `'` doubled.

The unit tests in `server/test/unit/procedure-files.test.ts` check the
`COMMENT`, that `Called by:` names every calling routine, that the files it
names exist, and that `Errors:` names every code the routine raises itself.

```sql
-- game_vote_name: the name a person's votes go by in a game: the alias of
-- their seat when the game votes by alias, else their user name.
--
-- Access: none
-- Called by: game_non_voters, game_votes, tally_game and tally_rows
--   (inventory: function Get_name)
-- Parameters: p_game_id, p_user_id
-- Returns: the alias or the name; NULL for an unknown user
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `game_vote_name`(
  p_game_id INT, p_user_id INT
) RETURNS VARCHAR(255)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The name a person''s votes go by in a game: the alias of their seat when the game votes by alias, else their user name.'
BEGIN
  …
END
```

The rest of the file layout is in [database.md](database.md). Changing a
`COMMENT` changes the statement's hash, so the routine is redeployed; nothing
else needs doing.

## SQL: tables, columns, views and triggers

Every table and every column in `sql/werewolf_schema.sql` has a `COMMENT`; a
migration that adds one writes its `COMMENT` too, in the same words as the schema
file. Views and triggers can't hold one, so each has a row in the "Views and
triggers" tables of [database.md](database.md). `server/test/unit/erd.test.ts`
checks both.

## Generated documents

Two documents are made from the code, and a unit test fails when one is out of date:

- `npm run openapi` writes `docs/api/openapi.json`, the API description (see `docs/dev/api.md`).
- `npm run erd` writes the data model diagrams in `docs/dev/erd/` from `sql/werewolf_schema.sql`:
  an overview and one diagram per area. A new table needs a line in `server/src/erd/areas.ts`;
  `docs/dev/erd/README.md` explains how to read them.
