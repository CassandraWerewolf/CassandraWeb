# The jobs service

Everything that runs on a clock or talks to BGG runs in one process: `server/src/jobs/`,
started by `npm run jobs -- run` (the `jobs` image). **Exactly one copy runs:** a second would
post tallies and GeekMail twice. If work gets slow, do more inside this process; never add copies.

## The loops

| Loop | How often | What (file) |
|---|---|---|
| Rounds | a round, then a 60 s pause; rounds never overlap | Physics orders first (when `CASSY_PHYSICS=on`, `physics.ts`), then the collector (`collector.ts`: new BGG posts, the vote scanner `votes.ts`, the tally post `tallyPost.ts`), then automod (when `CASSY_AUTOMOD=on`, `automod.ts`), then the Better Stack heartbeat |
| BGG outbox | every 15 s | `outbox.ts`: sends the rows in `Bgg_actions` (thread replies, player-list edits, GeekMail), one write at a time |
| Web Push | every 15 s | `push.ts`: chat notices (after 2 minutes still unread, once per room until read), mentions, dusk and dawn reminders, tests |
| Daily | once a day at `CASSY_DAILY_AT_UTC` (10:00 UTC by default) | `daily.ts`: stale sign-ups (`staleGames.ts`), avatars (`avatars.ts`), deleted BGG accounts (`deletedAccounts.ts`: cancels sign-ups whose moderators are all gone, takes them off sign-up lists, tells Admin and Staff about games in progress left without a moderator), trimming the live outbox, old shared web assets, then the Fun Statistics (`stats_refresh`, last because it takes longest) |

Each task runs in its own `try/catch`: one that fails is logged and the round goes on. After its
tasks a round rings the live doorbell, so open pages see new votes and tallies at once. On TERM
or INT the service finishes the round in progress, then exits.

The heartbeat is sent only after a round that reached the database, so a silent heartbeat means
the jobs are stuck or the database is down.

## Talking to BGG

- **One HTTP client** (`server/src/bgg/client.ts`): https only, no redirects, a time and size
  limit, and the User-Agent from `CASSY_BGG_USER_AGENT`. BGG's Cloudflare rule allows only that
  exact value, so it is a secret: it lives in the environment, never in the repo.
- **Reads** (the post collector, thread and user checks, avatars) use BGG's XML API with
  `BGG_API_TOKEN`.
- **Writes** go through one writer (`server/src/bgg/write.ts`) that logs in as Cassandra and
  sends one write at a time. Nothing is written unless `CASSY_BGG_WRITE=on`; while it's off the
  outbox rows wait. For a test, `CASSY_BGG_WRITE_THREADS` and `CASSY_BGG_MAIL_TO` limit where
  writes may go.
- **The outbox:** pages never call BGG to write. A procedure records what BGG should be told in
  `Bgg_actions` (ids only, in the same transaction as the change); the outbox loop writes the text
  at send time from the data as it is then, so a player-list post always shows the current list.
  A row whose send was started but never confirmed is not resent by itself (BGG might have it).

## One-off commands

`npm run jobs -- <command>` runs one task and exits. The list is at the top of
`server/src/jobs/cli.ts`; the common ones:

| Command | What |
|---|---|
| `collect <game>` | Fetch one game's thread now, scan it and post a changed tally |
| `scan-votes <game>` | Scan the game's new posts for votes |
| `reset-votes <game>` | Clear the game's posts, votes and tally so it is read again from the start |
| `outbox` | Send the BGG outbox once |
| `push` | One Web Push round |
| `stale-games`, `avatars`, `deleted-accounts` | One daily job; a dry run unless `--apply` |
| `trim-live` | Delete live events older than a day |
| `physics [<game>]` | One physics round (refused while `CASSY_PHYSICS` is off) |
| `automod [<game>]` | One automod round |

Run them against a development database only: with BGG writing on they post for real.

## Switches

| Setting | Default | Off means |
|---|---|---|
| `CASSY_BGG_WRITE` | off | Nothing reaches BGG; outbox rows wait |
| `CASSY_PHYSICS` | off | Physics orders wait; setup still works |
| `CASSY_AUTOMOD` | off | Automod rounds don't run; new automod games are refused |
| `CASSY_BGG_CREATE_THREADS` | off | Cassandra makes no new BGG threads: an automod game needs a thread made on BGG first |

Production turns all four on (automod and thread creation since 2026-12-28).
The full list of settings: `server/env.example`.
