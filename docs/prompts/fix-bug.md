# Fix a bug

Copy this into your AI coding tool and fill in the blanks.

---

**Bug:** <what happens>, **expected:** <what should happen>, **where:** <page, address or
command>, **steps:** <how to make it happen>.

**Read first:** `AGENTS.md`, `docs/dev/testing.md`, and the topic file for the part it's in
(the table in `AGENTS.md` says which).

**Steps:**
1. Find the cause before changing anything. Say what it is in one or two sentences.
2. Write a test that fails because of the bug, and run it to see it fail.
3. Make the smallest change that fixes the cause, not the symptom.
4. Run the test again to see it pass. Look for the same mistake elsewhere and list where.
5. If the bug could show a player something they shouldn't see, say so first.

**Done when:** the new test passes, `npm test`, `npm run typecheck` and (if SQL changed)
`npm run test:db -- --local` pass.
