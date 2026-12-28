// The values PHP made for the login tests (fixtures/php-auth-reference.json).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** A password and the hash PHP made for it. */
interface Sample {
  password: string;
  hash: string;
}

/**
 * The shape of fixtures/php-auth-reference.json: password hashes of each kind, the placeholder hashes, a token and a BGG login cookie.
 */
export interface PhpReference {
  bcrypt_y: Sample;
  wrapped: Sample;
  md5: Sample;
  cost10: Sample;
  long: Sample;
  unicode: Sample;
  placeholders: { long: string; short: string };
  token: { selector: string; validator: string; validator_sha256: string };
  bgg: { key_b64: string; uid: number; password: string; cookie: string };
}

/** The PHP reference values, read once. */
export const php = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../fixtures/php-auth-reference.json'), 'utf8'),
) as PhpReference;
