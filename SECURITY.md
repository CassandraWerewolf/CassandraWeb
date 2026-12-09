# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue, pull request, or discussion for a
security problem.

Report it privately through GitHub instead:
**Security** tab → **Report a vulnerability**
(<https://github.com/CassandraWerewolf/CassandraWeb/security/advisories/new>).

Please include:
- what the problem is and where (page, file, or URL)
- steps to reproduce it, or a proof of concept
- what an attacker could do with it

## What to expect

This is a volunteer-run project. We aim to:
- acknowledge your report within **7 days**
- tell you whether we accept it, and our plan, within **30 days**
- credit you in the advisory when it is published, unless you'd rather stay anonymous

## Scope

In scope:
- this repository's code
- the live site at https://cassandrawerewolf.com

Out of scope:
- denial-of-service or load testing against the live site
- automated scanner output with no demonstrated impact
- issues in BoardGameGeek itself (report those to BGG)

## Supported versions

Only the current `main` branch, which is what runs on the live site,
receives security fixes.

## Testing guidelines

Please test only against your own accounts and data, and never access,
change, or delete other players' data. Stop and report as soon as you
confirm an issue.
