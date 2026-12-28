# Contributing

Thanks for helping with Cassandra. Bugs and ideas: [open an issue](../../issues/new/choose).
Security problems: see [SECURITY.md](SECURITY.md), not an issue.

## Making a change

1. Read [AGENTS.md](AGENTS.md): the project's hard rules on one page, and which topic file in
   [docs/dev/](docs/dev/) covers what you're about to touch. It is written for people and AI
   coding tools alike.
2. Set up the project: [README.md](README.md), "Running it locally".
3. Make one focused change on a branch. Add or update its tests ([docs/dev/testing.md](docs/dev/testing.md))
   and its doc comments ([docs/dev/documentation.md](docs/dev/documentation.md)).
4. Before you open a pull request, from the repo root:

   ```bash
   npm test
   npm run typecheck
   npm run test:db -- --local
   ```

   and `npm run e2e` if you changed a page.
5. Open a pull request against `main` saying what changed and how you checked it. A code owner
   reviews every pull request. **Merging to `main` deploys to production**, so nothing merges
   until it has been tried.

## Please don't

- commit `.env` files, keys, tokens, database dumps or anything with real players' data;
- add SQL outside `sql/procedures/` and `sql/migrations/`;
- change what a player can see without a permission test that proves who sees it.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
