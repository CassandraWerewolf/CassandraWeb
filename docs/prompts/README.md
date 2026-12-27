# Prompts

Ready-made prompts to paste into an AI chat or coding tool. Each names only the docs it needs,
so the tool reads little and follows the project's rules.

## For contributors (AI coding tools)

Fill in the blanks, then paste the prompt into your tool in a clone of this repo. The tool
also reads [AGENTS.md](../../AGENTS.md) by itself.

| Prompt | When |
|---|---|
| [add-endpoint.md](add-endpoint.md) | Add or change an API endpoint |
| [change-database.md](change-database.md) | A migration: tables, columns, views, triggers |
| [desktop-page.md](desktop-page.md) | Add or change a page of the desktop site |
| [mobile-change.md](mobile-change.md) | Change the mobile app |
| [fix-bug.md](fix-bug.md) | Fix a bug, starting with a failing test |
| [background-job.md](background-job.md) | Add work to the jobs service |
| [review-secrecy.md](review-secrecy.md) | Review a change for permission and secrecy leaks |
| [update-dependencies.md](update-dependencies.md) | Update packages to their latest versions |
| [explain-code.md](explain-code.md) | Understand a part of the code |

## For players and moderators (any AI chat tool)

These write a file you import on the site. No code or clone needed.

| Prompt | Makes |
|---|---|
| [player-automod-template.md](player-automod-template.md) | An automod template (a game Cassandra moderates by herself) |
| [player-physics-setup.md](player-physics-setup.md) | A physics setup (a game's map, its ways and its items) |

`npm test` checks that every file path in these prompts exists, and that each player prompt's
example imports cleanly. Update a prompt in the same commit as the code it describes.
