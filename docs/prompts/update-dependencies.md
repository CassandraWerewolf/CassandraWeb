# Update dependencies

Copy this into your AI coding tool.

---

**Task:** update the packages to their latest versions.

**Read first:** `AGENTS.md`, `docs/dev/testing.md`.

**Steps:**
1. From the repo root, `npm outdated --workspaces` lists what is behind. Check each version
   against the registry; don't trust memory.
2. Versions are exact (no `^` or `~`). Update one package or one family at a time.
3. Read the release notes of every major update and list what changes for this project.
4. Notes in the workspace READMEs explain any package held back on purpose (for example
   TypeScript, held for `vue-tsc`); check whether the reason still holds.
5. Update the pinned versions outside npm too: the Docker base images (`docker/Dockerfile`,
   the compose files) and the GitHub Actions (pinned by commit hash in `.github/workflows/`).

**Done when:** `npm test`, `npm run typecheck`, `npm run test:db -- --local` and `npm run e2e`
pass, and `npm audit` reports nothing new.
