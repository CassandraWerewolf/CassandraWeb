# common-passwords.txt.gz

The common passwords a new password may not be (server/src/auth/passwords.ts),
used on their own when Pwned Passwords can't be reached.

- **Source:** SecLists, `Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt`
  (https://github.com/danielmiessler/SecLists), downloaded 2026-12-25.
- **License:** MIT, Copyright (c) 2018 Daniel Miessler.
- **Kept:** the passwords of 12 or more characters (the site's minimum), lower-cased,
  duplicates removed, sorted: 46,146 lines, one per line, gzipped.

To rebuild it:

```sh
curl -sfL -o top1m.txt https://raw.githubusercontent.com/danielmiessler/SecLists/master/Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt
tr -d '\r' < top1m.txt | LC_ALL=C.UTF-8 awk 'length($0)>=12 {print tolower($0)}' | LC_ALL=C sort -u | gzip -9n > common-passwords.txt.gz
```
