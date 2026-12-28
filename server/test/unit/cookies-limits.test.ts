// Small helpers: PHP-style cookie decoding, IPs and the wait text.
import { describe, expect, it } from 'vitest';
import { phpUrlDecode } from '../../src/auth/cookies.ts';
import { minutesText, normalizeIp } from '../../src/auth/limits.ts';

describe('phpUrlDecode (as PHP decoded $_COOKIE)', () => {
  it.each([
    ['test-only+correct+horse', 'test-only correct horse'],
    ['a%2Bb', 'a+b'],
    ['p%C3%A4ss', 'päss'],
    ['100%', '100%'],
    ['%zz', '%zz'],
    ['%4', '%4'],
    ['%41%42', 'AB'],
    ['plain', 'plain'],
  ])('%s → %s', (raw, decoded) => {
    expect(phpUrlDecode(raw)).toBe(decoded);
  });
});

describe('normalizeIp', () => {
  it.each([
    ['192.0.2.1', '192.0.2.1'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['2001:db8::1', '2001:db8::1'],
    ['', null],
    [undefined, null],
    ['not an ip', null],
    ['192.0.2.300', null],
  ])('%s → %s', (raw, ip) => {
    expect(normalizeIp(raw)).toBe(ip);
  });
});

describe('minutesText', () => {
  it('says 1 minute or N minutes', () => {
    expect(minutesText(1)).toBe('1 minute');
    expect(minutesText(15)).toBe('15 minutes');
  });
});
