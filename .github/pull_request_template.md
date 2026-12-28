## What this PR does

<!-- One or two sentences. -->

## Security review (reviewer: ~5 minutes)

Check each box, or write "n/a" next to it. Anything unchecked needs a comment explaining why.
The rules behind each box are in `AGENTS.md` ("Hard rules") and `docs/dev/`.

**Automated checks**
- [ ] The `rebuild`, `security` and CodeQL checks passed. Any new finding is fixed, or explained and accepted below.
- [ ] I ran `/security-review` in Claude Code on this branch and addressed or dismissed each finding.

**Code**
- [ ] **SQL:** the database is reached only through stored procedures (`callProc`). No SQL text in `server/` outside `server/src/db/`.
- [ ] **Access:** each new route declares `login`, `maxLevel` or `public`; each new procedure's `Access:` header lists only the accounts that need it; game rules (moderator, player, alive, phase) are checked inside the procedure too.
- [ ] **Who is asking** comes from `req.auth`, never from an id the browser sends.
- [ ] **Answers** go through their zod shape, so no new column reaches the browser by accident.
- [ ] **Secrecy:** nothing shows a role, an alias's owner, hidden text or someone's activity that the page wouldn't show that viewer.
- [ ] **Output:** user text is shown as text; `v-html` only for HTML the server cleaned (`safeHtml`) or the BBCode preview.
- [ ] **State changes** (create, edit, delete, vote) are POST, PUT or DELETE with a JSON body, never a GET link or data in the URL.
- [ ] **Shell:** no `child_process` or other way to run a command, unless truly needed, and then never with user input.

**Secrets, files, and dependencies**
- [ ] No passwords, tokens, keys, `.env` contents or the BGG User-Agent value in the diff.
- [ ] No debug, test or demo pages or routes added.
- [ ] New packages or images are needed, actively maintained, pinned to a version, and the lockfile is updated.

## Notes for accepted risks

<!-- If you accepted a finding, say what it is and why. -->
