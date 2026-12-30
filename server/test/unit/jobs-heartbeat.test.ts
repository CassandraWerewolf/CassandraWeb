// The jobs service's Better Stack heartbeat URL: from the environment variable in
// development, from a file (a Swarm secret) in prod, and an error that never shows the
// value when the file can't be read.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { heartbeatUrlFromEnv } from '../../src/jobs/cli.ts';

describe('heartbeatUrlFromEnv', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cassy-heartbeat-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('is null when neither setting is there: no heartbeat', () => {
    expect(heartbeatUrlFromEnv({})).toBeNull();
    expect(heartbeatUrlFromEnv({ CASSY_HEARTBEAT_URL: '' })).toBeNull();
  });

  it('reads the plain variable', () => {
    expect(heartbeatUrlFromEnv({ CASSY_HEARTBEAT_URL: 'https://example.test/beat' })).toBe('https://example.test/beat');
  });

  it('reads the file, without its trailing newline, and prefers it to the variable', async () => {
    const file = join(dir, 'url');
    await writeFile(file, 'https://example.test/from-file\n');
    expect(heartbeatUrlFromEnv({ CASSY_HEARTBEAT_URL_FILE: file })).toBe('https://example.test/from-file');
    expect(heartbeatUrlFromEnv({ CASSY_HEARTBEAT_URL_FILE: file, CASSY_HEARTBEAT_URL: 'https://example.test/var' })).toBe(
      'https://example.test/from-file',
    );
  });

  it('refuses a file it cannot read, naming the setting, not a value', () => {
    expect(() => heartbeatUrlFromEnv({ CASSY_HEARTBEAT_URL_FILE: join(dir, 'missing') })).toThrow(
      "CASSY_HEARTBEAT_URL_FILE names a file that can't be read",
    );
  });
});
