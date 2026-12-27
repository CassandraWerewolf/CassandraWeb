# Documentation

Every document in this repo, by who it's for. The published site (GitHub Pages, from this
folder) starts at [index.html](index.html): the API reference and the data model diagrams.

## Players and moderators

| Document | What |
|---|---|
| [guides/physics.md](guides/physics.md) | Physics for moderators: building a game's map, items, orders and the schedule |
| [prompts/player-automod-template.md](prompts/player-automod-template.md) | Have an AI chat tool write an automod template to import |
| [prompts/player-physics-setup.md](prompts/player-physics-setup.md) | Have an AI chat tool write a physics setup to import |

The site itself has the Moderator's Guide (`/help/moderators`) and the secrecy pledge (`/pledge`).

## Developers

| Document | What |
|---|---|
| [AGENTS.md](../AGENTS.md) | Start here: the hard rules on one page, and which topic file covers what |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | How to send a change |
| [README.md](../README.md) | The project, the stack, running it locally |
| [dev/architecture.md](dev/architecture.md) | How the pieces fit, with a diagram |
| [dev/database.md](dev/database.md) | Stored procedures, accounts, deploying them, database tests |
| [dev/api.md](dev/api.md) | Endpoint conventions, statuses and refusals |
| [dev/ui.md](dev/ui.md) | Building pages: Vuetify first, the classic and moonlit looks |
| [dev/jobs.md](dev/jobs.md) | The jobs service: collector, BGG writes, push, daily jobs |
| [dev/testing.md](dev/testing.md) | Which test suite proves what, and where a new test goes |
| [dev/documentation.md](dev/documentation.md) | Doc comments, and the generated API spec and diagrams |
| [dev/erd/README.md](dev/erd/README.md) | The data model diagrams and how to read them |
| [api/](api/) | The API reference: `openapi.json` (made by `npm run openapi`) and its Swagger page |
| [prompts/README.md](prompts/README.md) | Ready-made prompts for AI coding tools |
| [server/README.md](../server/README.md), [web/README.md](../web/README.md), [mobile/README.md](../mobile/README.md) | Each workspace's own notes |

## Operators

| Document | What |
|---|---|
| [deploy/README.md](../deploy/README.md) | Deploys, rollbacks, backups and the server scripts |
| [security/ci-security-setup.md](security/ci-security-setup.md) | The security checks in CI and the GitHub settings behind them |
| [security/quarterly-review.md](security/quarterly-review.md) | The quarterly security review |
| [SECURITY.md](../SECURITY.md) | Reporting a security problem |

## Working notes, removed at go-live

`rebuild/` and `mobile-phase-2-plan.md` are the rebuild's plans, inventory and cutover runbook.
They go away once the rebuilt site is live; git history keeps them.
