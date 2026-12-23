// The values PHP made for the login tests (fixtures/php-auth-reference.json).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface Sample {
  password: string;
  hash: string;
}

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

export const php = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../fixtures/php-auth-reference.json'), 'utf8'),
) as PhpReference;
