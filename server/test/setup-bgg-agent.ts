// Every server test run (unit and database) starts with a made-up BGG
// User-Agent, as the API and the jobs service set the real one at start-up
// from CASSY_BGG_USER_AGENT. The real value is never in the repo.
import { setBggUserAgent } from '../src/bgg/client.ts';

/** The made-up BGG User-Agent the tests run with (not BGG's real one). */
export const TEST_BGG_USER_AGENT = 'CassandraTest/0 (made up for tests)';

setBggUserAgent(TEST_BGG_USER_AGENT);
