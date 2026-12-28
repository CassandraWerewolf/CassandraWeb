// The API's settings (src/api/config.ts).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../src/api/config.ts';

const PASSWORDS = {
  CASSY_DB_PASSWORD_GUEST: 'pw-guest',
  CASSY_DB_PASSWORD_PLAYER: 'pw-player',
  CASSY_DB_PASSWORD_STAFF: 'pw-staff',
  CASSY_DB_PASSWORD_ADMIN: 'pw-admin',
  CASSY_BGG_USER_AGENT: 'CassandraTest/0 (made up)',
};

const KEY = Buffer.alloc(32, 7).toString('base64');

/**
 * The problems loadConfig finds in an environment.
 *
 * @param env - the environment to check
 * @returns the problem lines; empty when the settings are fine
 */
function problemsOf(env: NodeJS.ProcessEnv): string[] {
  try {
    loadConfig(env);
    return [];
  } catch (err) {
    if (err instanceof ConfigError) return err.problems;
    throw err;
  }
}

describe('loadConfig', () => {
  it('has defaults for everything but the passwords', () => {
    const c = loadConfig({ ...PASSWORDS });
    expect(c).toMatchObject({ host: '127.0.0.1', port: 3100, logLevel: 'info', trustProxy: false });
    expect(c.db).toEqual({
      database: 'werewolf',
      host: '127.0.0.1',
      port: 3306,
      passwords: { guest: 'pw-guest', player: 'pw-player', staff: 'pw-staff', admin: 'pw-admin' },
    });
  });

  it('reads the settings it is given', () => {
    const c = loadConfig({
      ...PASSWORDS,
      CASSY_API_HOST: '0.0.0.0',
      CASSY_API_PORT: '8080',
      CASSY_LOG_LEVEL: 'warn',
      CASSY_TRUST_PROXY: '10.0.0.0/8',
      CASSY_DB_SOCKET: '/run/mysqld/mysqld.sock',
      CASSY_DB_NAME: 'werewolf_x',
    });
    expect(c).toMatchObject({ host: '0.0.0.0', port: 8080, logLevel: 'warn', trustProxy: '10.0.0.0/8' });
    expect(c.db).toMatchObject({ socketPath: '/run/mysqld/mysqld.sock', database: 'werewolf_x' });
    expect(c.db.host).toBeUndefined();
  });

  it('serving the site: off by default, any Host only when asked', () => {
    const c = loadConfig({ ...PASSWORDS });
    expect(c.site).toBeNull();
    expect(c.allowedHosts).toEqual(['cassandrawerewolf.com']);
    expect(loadConfig({ ...PASSWORDS, CASSY_ALLOWED_HOSTS: '*' }).allowedHosts).toBeNull();
  });

  it('reads the build folders, the shared assets folder and the avatars folder', () => {
    const c = loadConfig({
      ...PASSWORDS,
      CASSY_WEB_DIST: '/app/web/dist',
      CASSY_MOBILE_DIST: '/app/mobile/dist',
      CASSY_WEB_ASSETS_DIR: '/var/lib/cassy-web-assets',
      CASSY_AVATAR_DIR: '/var/lib/cassy-avatars',
    });
    expect(c.site).toEqual({
      webDist: '/app/web/dist',
      mobileDist: '/app/mobile/dist',
      sharedAssets: '/var/lib/cassy-web-assets',
      avatarDir: '/var/lib/cassy-avatars',
    });
  });

  it('refuses relative folders and malformed tunnel ranges', () => {
    expect(problemsOf({ ...PASSWORDS, CASSY_WEB_DIST: 'web/dist', CASSY_TRUST_PROXY: '10.250.0.0/40' })).toEqual([
      'CASSY_TRUST_PROXY must be address ranges like 10.250.0.0/24, separated by commas',
      'CASSY_WEB_DIST must be an absolute path',
    ]);
  });

  it('switches automod on only for CASSY_AUTOMOD=on', () => {
    expect(loadConfig({ ...PASSWORDS }).automod).toBe(false);
    expect(loadConfig({ ...PASSWORDS, CASSY_AUTOMOD: 'off' }).automod).toBe(false);
    expect(loadConfig({ ...PASSWORDS, CASSY_AUTOMOD: 'ON' }).automod).toBe(false);
    expect(loadConfig({ ...PASSWORDS, CASSY_AUTOMOD: 'on' }).automod).toBe(true);
  });

  it("doesn't need the jobs account's password", () => {
    expect(loadConfig({ ...PASSWORDS }).db.passwords.jobs).toBeUndefined();
  });

  it('lists every missing password by name', () => {
    expect(problemsOf({ CASSY_DB_PASSWORD_GUEST: 'x' })).toEqual([
      'CASSY_DB_PASSWORD_PLAYER (or CASSY_DB_PASSWORD_PLAYER_FILE) is missing or empty',
      'CASSY_DB_PASSWORD_STAFF (or CASSY_DB_PASSWORD_STAFF_FILE) is missing or empty',
      'CASSY_DB_PASSWORD_ADMIN (or CASSY_DB_PASSWORD_ADMIN_FILE) is missing or empty',
      "CASSY_BGG_USER_AGENT (or CASSY_BGG_USER_AGENT_FILE) is missing: BGG's Cloudflare rule lets only the agreed User-Agent through",
    ]);
  });

  it("needs BGG's User-Agent: one line of printable characters, never shown back", () => {
    expect(loadConfig({ ...PASSWORDS }).bggUserAgent).toBe('CassandraTest/0 (made up)');
    const problems = problemsOf({ ...PASSWORDS, CASSY_BGG_USER_AGENT: 'secret-ua\r\nX-Evil: 1' });
    expect(problems).toEqual(['CASSY_BGG_USER_AGENT must be 1-200 printable characters (no line breaks)']);
    expect(problems.join(' ')).not.toMatch(/secret-ua/);
  });

  it('refuses bad ports and log levels, and never shows a value', () => {
    const problems = problemsOf({ ...PASSWORDS, CASSY_API_PORT: '99999', CASSY_DB_PORT: 'abc', CASSY_LOG_LEVEL: 'loud' });
    expect(problems).toHaveLength(3);
    expect(problems.join(' ')).not.toMatch(/99999|abc|loud|pw-/);
  });

  describe('password files (Docker secrets)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cassy-config-'));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('reads a password from a file, without its final line break', () => {
      const file = join(dir, 'guest');
      writeFileSync(file, 'from-file\n');
      const { CASSY_DB_PASSWORD_GUEST: _, ...rest } = PASSWORDS;
      expect(loadConfig({ ...rest, CASSY_DB_PASSWORD_GUEST_FILE: file }).db.passwords.guest).toBe('from-file');
    });

    it("says so when the file can't be read", () => {
      expect(problemsOf({ ...PASSWORDS, CASSY_DB_PASSWORD_STAFF_FILE: join(dir, 'missing') })).toEqual([
        "CASSY_DB_PASSWORD_STAFF_FILE names a file that can't be read",
      ]);
    });

    it('reads the BGG cookie key from a file', () => {
      const file = join(dir, 'cookie-key');
      writeFileSync(file, `${KEY}\n`);
      expect(loadConfig({ ...PASSWORDS, CASSY_COOKIE_KEY_FILE: file }).bggCookieKey).toEqual(Buffer.alloc(32, 7));
      expect(problemsOf({ ...PASSWORDS, CASSY_COOKIE_KEY_FILE: join(dir, 'missing') })).toEqual([
        "CASSY_COOKIE_KEY_FILE names a file that can't be read",
      ]);
    });
  });

  describe('the "Remember BGG password" key', () => {
    it('is read when it is 32 bytes of base64', () => {
      expect(loadConfig({ ...PASSWORDS, CASSY_COOKIE_KEY: KEY }).bggCookieKey).toEqual(Buffer.alloc(32, 7));
    });

    it('is optional: missing or wrong, the feature is off and the API still starts', () => {
      expect(loadConfig({ ...PASSWORDS }).bggCookieKey).toBeNull();
      expect(loadConfig({ ...PASSWORDS, CASSY_COOKIE_KEY: 'c2hvcnQ=' }).bggCookieKey).toBeNull();
    });
  });
});
