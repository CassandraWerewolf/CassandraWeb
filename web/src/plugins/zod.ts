import { z } from 'zod'

// The site's Content Security Policy forbids compiling code at run time. zod
// would test once whether it may (new Function), and even caught, that test
// counts as a breach of the policy; jitless turns the test and the compiled
// checks off. Imported first in main.ts, before any shape is used. (The server
// keeps zod's faster compiled checks.)
z.config({ jitless: true })
