# Cassandra Web

Cassandra Web is the website behind [cassandrawerewolf.com](https://cassandrawerewolf.com).
It supports games of **Werewolf** (a social-deduction game, also known as Mafia) that are played
in forum threads on [BoardGameGeek](https://boardgamegeek.com) (BGG).

Players and moderators use it to:

- find games, sign up, and schedule new ones
- see vote tallies, which are built automatically by reading posts from the BGG game threads,
  and replay a game's votes in the VoteViewer (`/voteviewer/`)
- run game chat, moderator tools, and automated moderation ("automod")
- browse player stats, rankings, awards, and profiles (with each player's BGG avatar)

There is also a mobile app at `/m/` (see [mobile/README.md](mobile/README.md)). It covers your
games, chat, game actions and sign-ups. It isn't linked from the site yet.

## What's in this repo

| Path | What it is |
| --- | --- |
| `werewolf/` | The PHP web app (served by Apache). `index.php` is the home page. `werewolf/api/` is the JSON API the mobile app uses. |
| `mobile/` | The mobile app (Vue 3 + Vuetify), built into the site image and served at `/m/`. See [mobile/README.md](mobile/README.md). |
| `bin/` | Background scripts (Perl, shell and PHP) that collect BGG posts, count votes, run automod, update rankings, and run the daily jobs. Also the test scripts (`test_*`). |
| `sql/` | Database schema (`werewolf_schema.sql`), stored routines and triggers (`werewolf_routines.sql`), migrations (`migrations/`), and the place to put the data dump. |
| `php/` | The Docker image (`Dockerfile`) and Apache configs for development and production (`/m/` in `mobile.conf`, `/avatars/` in `avatars.conf`). |
| `deploy/` | The production deploy script and how deploys work. |
| `docs/` | Plans and security notes: the mobile API plan, CI security setup, quarterly review. |
| `docker-compose.yml` | Local development setup. |
| `docker-compose.prod.yml` | Production stack. Portainer holds the copy production actually runs (see [deploy/README.md](deploy/README.md)). |

The stack is PHP 8.5 on Apache with MariaDB 12.3. The database runs on MariaDB's own defaults
(strict SQL mode, utf8mb4); the rebuild migrations in `sql/migrations/` moved it off the old
MySQL 5.6 settings the code was written for.

## Running it locally

You need Docker (for example Docker Desktop or OrbStack).

1. **Get the data dump.** Ask the maintainer for a recent copy of `werewolf_data.sql`.
   It contains real user data, so it is git-ignored. Never commit it.
2. **Put it at `sql/werewolf_data.sql`.**
3. **Build and start:**

   ```bash
   docker compose up -d --build
   ```

   The first start creates the database and loads the schema, then the data, then the
   triggers. This takes a few minutes. You can watch progress with `docker compose logs -f db`.
4. **Open <http://localhost:8080>.**

Local development uses port 8080 (and 8443 for HTTPS) so it won't clash with anything else
using the standard ports on your machine. Production uses the standard ports 80 and 443. To use
a different local port, change the `ports` lines in `docker-compose.yml`.

Your edits to `werewolf/` and `bin/` take effect right away without a rebuild, because those
folders are mounted into the container.

Optional settings go in a `.env` file next to `docker-compose.yml`. It's git-ignored: never commit it.

| Setting | What it's for |
| --- | --- |
| `CASSY_COOKIE_KEY` | Encrypts the "Remember BGG password" cookie. Without it, that option is off. |
| `BGG_API_TOKEN` | BGG's XML API answers 401 without it. Needed for the profile's "Refresh from BGG" avatar button and the daily avatar job. |

### Common tasks

| Task | Command |
| --- | --- |
| Stop (keeps the database) | `docker compose down` |
| Reload the database from the dump (**deletes all local DB changes and saved avatars**) | `docker compose down -v && docker compose up -d` |
| Rebuild after changing `php/Dockerfile` | `docker compose up -d --build` |
| Start the BGG post collector | `docker compose --profile scripts up -d` |

The post collector does not start by default because it contacts BoardGameGeek. Start it only
when you need it.

## Background jobs

In production the `scripts` service runs a loop (`docker-compose.prod.yml`):

| Job | How often | What it does |
| --- | --- | --- |
| `bin/run_collect_posts.sh` | Every minute | Reads new posts from the BGG game threads, counts votes, and logs when each day and night begins (`Game_day_log`). |
| `bin/stale_games.php` | Once a day | Warns moderators of stale sign-ups by geekmail, then cancels them 14 days later. Stale means the start date passed, or a starts-when-full game has been full for 30 days or open for a year. |
| `bin/avatars.php` | Once a day | Refreshes the BGG avatars of active players and deletes avatar files nothing uses. |

The daily jobs are dry runs unless given `--apply`: run one by hand without it to see what it would
do. With `--apply` each runs at most once in 23 hours. The loop also starts them when the
container starts, so they run once after every deploy. Physics and automod are switched off in
production.

## BGG avatars

Players' avatars come from BGG but are never hotlinked. Each one is fetched once and saved as a
small WebP file in the `avatars` volume, served at `/avatars/`; `Bio.avatar` holds only the file
name (`<user id>-<BGG avatar id>.webp`). The profile's **Refresh from BGG** button and the daily
job keep them current (`werewolf/php/avatar.php`). The mobile app never shows an avatar beside an
alias, because the picture would show who it is.

## Database changes

Change the schema with a migration in `sql/migrations/` (with a rollback file), and update
`werewolf_schema.sql` to match so a fresh database gets it too. Existing databases (the dev VM,
production) don't pick up migrations by themselves: run each one by hand. Write migrations so they
are safe to run **before** the code that uses them is deployed, and run them on production before
merging.

## Tests

Test scripts live in `bin/` and run against the dev database, inside the web container:

```bash
docker compose exec -T web php /opt/werewolf/test_safe_html.php
```

| Script | Checks |
| --- | --- |
| `test_api.sh` | The mobile API's login, logout and blocked-user handling (needs a test account; see the script's header) |
| `test_api_chat.php`, `test_api_chat_write.php`, `test_api_chat_phases.php`, `test_api_game_actions.php` | The chat and game-action API: who may see what, and that no alias or hidden member leaks |
| `test_safe_html.php`, `test_chat_markup.php` | HTML cleaning and the chat's Discord-style formatting |
| `test_game_deadlines.php`, `test_game_day_log.php`, `test_close_game.php` | Deadlines, the day/night log, and closing an abandoned game |
| `test_avatar.php` | Avatar file names, allowed download links, and WebP conversion |
| `test_login_limit.php` | The limit on failed logins: from one IP, to one user, through the API, the login form and the old cookies |
| `test_password_rules.php` | The rules for new passwords, and the change-password page (current password, limits) |

Each prints `ok` or `FAIL` per check and a total at the end.

## Contributing and deploying

1. Make your change on a branch and open a pull request against `main`.
2. Test it locally (see above) before asking for review. A code owner reviews every PR.
   Every PR also runs the `security` checks (dependency audit, Psalm taint analysis, Trivy,
   gitleaks). To run them yourself first, see
   [Running the checks locally](docs/security/ci-security-setup.md#running-the-checks-locally).
3. **Merging to `main` deploys to production automatically.** GitHub Actions builds the image,
   checks the syntax of every PHP file, publishes it to Docker Hub, and rolls it out to the server.
   Other branches are never deployed.
4. **A deploy only updates the `web` and `scripts` services.** Database and cloudflared versions,
   volumes, settings and the jobs loop change only when the stack is updated in Portainer. That
   includes Dependabot's image bumps. Migrations are run by hand (see "Database changes").

For how the deploy works, plus manual deploys and rollbacks, see
[deploy/README.md](deploy/README.md).

Found a bug or have an idea? [Open an issue](../../issues/new/choose).
