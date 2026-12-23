// The login test users (fixtures.sql, users 900-906) and helpers to look at
// what logging in left behind. Hashes were made by PHP
// (fixtures/php-auth-reference.json); resetLoginUsers puts them back.
import { php } from '../support/php-reference.ts';
import { rootQuery } from './helpers.ts';

export const U = { y: 900, wrapped: 901, md5: 902, cost10: 903, none: 904, blocked: 905, placeholder: 906 } as const;
export const HASHES: Record<number, string> = {
  [U.y]: php.bcrypt_y.hash,
  [U.wrapped]: php.wrapped.hash,
  [U.md5]: php.md5.hash,
  [U.cost10]: php.cost10.hash,
  [U.none]: 'none',
  [U.blocked]: php.bcrypt_y.hash,
  [U.placeholder]: php.placeholders.long,
};
export const PW = php.bcrypt_y.password;
export const IP1 = '192.0.2.1';
export const IP2 = '192.0.2.2';
export const IP3 = '2001:db8::3';
export const YEAR = 365 * 86_400;

export async function storedHash(id: number): Promise<string> {
  const [row] = await rootQuery<{ password: string }>('SELECT password FROM Users WHERE id = ?', [id]);
  return row!.password;
}

export async function tokensOf(id: number): Promise<{ persistent: number; days: number; selector: string }[]> {
  return rootQuery(
    `SELECT persistent, CAST(ROUND(TIMESTAMPDIFF(SECOND, NOW(), expires) / 86400) AS SIGNED) AS days, LOWER(HEX(selector)) AS selector
       FROM Remember_tokens WHERE user_id = ? ORDER BY id`,
    [id],
  );
}

export async function attempts(): Promise<{ kind: string; name: string | null; ip: string | null }[]> {
  return rootQuery('SELECT kind, name, INET6_NTOA(ip) AS ip FROM Auth_attempts ORDER BY id');
}

/** Adds `count` failed logins, `minutesAgo` minutes old. */
export async function failures(count: number, name: string | null, ip: string | ((i: number) => string) | null, minutesAgo = 0): Promise<void> {
  for (let i = 0; i < count; i++) {
    const address = typeof ip === 'function' ? ip(i) : ip;
    await rootQuery(
      "INSERT INTO Auth_attempts (kind, name, ip, created) VALUES ('login_fail', ?, INET6_ATON(?), NOW() - INTERVAL ? MINUTE)",
      [name, address, minutesAgo],
    );
  }
}

/** Every login test starts here: PHP's hashes, levels as in the fixtures, no tokens, no attempts. */
export async function resetLoginUsers(): Promise<void> {
  await rootQuery('DELETE FROM Auth_attempts');
  await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 900 AND 909');
  for (const [id, hash] of Object.entries(HASHES)) {
    await rootQuery('UPDATE Users SET password = ?, level = ? WHERE id = ?', [hash, Number(id) === U.blocked ? 0 : 3, Number(id)]);
  }
}
