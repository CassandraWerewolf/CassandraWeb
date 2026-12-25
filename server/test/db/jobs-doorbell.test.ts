// The jobs service's side of the live doorbell (src/live/doorbell.ts
// ValkeyRinger) on the run's throwaway Valkey with production's ACL users:
// the `jobs` user's ring reaches an API copy listening as `api`. Without
// Valkey in the run (CASSY_TEST_VALKEY_URL unset) only the "never throws"
// check runs.
import { Redis } from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';
import { EVENTS_CHANNEL, ValkeyRinger } from '../../src/live/doorbell.ts';

const valkeyUrl = process.env.CASSY_TEST_VALKEY_URL;
const apiPassword = process.env.CASSY_TEST_VALKEY_API_PASSWORD ?? '';
const jobsPassword = process.env.CASSY_TEST_VALKEY_JOBS_PASSWORD ?? '';
const open: { close(): void }[] = [];
afterAll(() => open.forEach((c) => c.close()));

describe.runIf(valkeyUrl)('the jobs doorbell (Valkey)', () => {
  it("the jobs user's ring reaches a listening API copy", async () => {
    const url = new URL(valkeyUrl!);
    const sub = new Redis({ host: url.hostname, port: Number(url.port), username: 'api', password: apiPassword, enableReadyCheck: false });
    open.push({ close: () => sub.disconnect() });
    const heard = new Promise<string>((resolve) => sub.on('message', (channel: string, message: string) => resolve(`${channel} ${message}`)));
    await sub.subscribe(EVENTS_CHANNEL);
    const log: string[] = [];
    const ringer = new ValkeyRinger({ url: valkeyUrl!, user: 'jobs', password: jobsPassword }, (l) => log.push(l));
    open.push(ringer);
    await ringer.ring();
    expect(await heard).toBe(`${EVENTS_CHANNEL} 1`);
    expect(log).toEqual([]);
  });
});

describe('the jobs doorbell without Valkey', () => {
  it('a ring that fails is logged once and never throws', async () => {
    const log: string[] = [];
    const ringer = new ValkeyRinger({ url: 'redis://127.0.0.1:1', user: 'jobs', password: 'x' }, (l) => log.push(l));
    open.push(ringer);
    await ringer.ring();
    await ringer.ring();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^\[live\] Valkey is not answering/);
  }, 15_000);
});
