// Automod step 5: the fixed texts and the rule set load's plan, on the
// repo's seed rule set files (read only).
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ORPHAN_RULESETS, planLoad, rulesetFileTemplate, rulesetText } from '../../../src/automod/rulesets.ts';
import { clockText, fillRuleset, GAME_NOTICE, lengthText, rulesPost, STARTER_RULESET, tieBreakText } from '../../../src/automod/texts.ts';

const SEED = resolve(import.meta.dirname, '../../../../werewolf/automod/rulesets');

describe('the texts', () => {
  it('say Cassandra and day kill, never Cassy or lynch, and name no former contacts', () => {
    for (const text of [STARTER_RULESET, GAME_NOTICE]) {
      expect(text).not.toMatch(/cassy|lynch|beta|melsana|jmilum/i);
    }
    expect(STARTER_RULESET).toContain('<daykill>');
    expect(GAME_NOTICE).toContain('Cassandra is moderating this game by herself.');
  });

  it('the starter is the old template.txt, reworded', () => {
    const old = readFileSync(resolve(SEED, 'template.txt'), 'utf8');
    expect(old).toContain('<lynch>');
    expect(STARTER_RULESET.split('\n')[0]).toBe(old.split('\n')[0]);
    expect(STARTER_RULESET.match(/\[b\][^[]+\[\/b\]/g)).toEqual(
      old.match(/\[b\][^[]+\[\/b\]/g)!.map((h) => h.replace('Lynch Rules', 'Day Kill Rules').replace('game[/b]', 'game.[/b]')),
    );
  });

  it('fills the placeholders, the old <lynch> too, every time, in any case', () => {
    const v = { daykill: '17:01', night: '09:01', tiebreaker: 'longest held vote' };
    expect(fillRuleset('<daykill> <DAYKILL> <lynch> <night> <Night> <tiebreaker>', v)).toBe('17:01 17:01 17:01 09:01 09:01 longest held vote');
    expect(fillRuleset('a $& b', v)).toBe('a $& b');
    expect(fillRuleset('<daykill>', { ...v, daykill: '$&$1' })).toBe('$&$1');
  });
});

describe('the rule set load', () => {
  it('reads a file name as its template', () => {
    expect(rulesetFileTemplate('01_ruleset.txt')).toBe(1);
    expect(rulesetFileTemplate('247_ruleset.txt')).toBe(247);
    expect(rulesetFileTemplate('template.txt')).toBeNull();
    expect(rulesetFileTemplate('1_ruleset.txt.bak')).toBeNull();
  });

  it('reads every seed file; the two Windows-1252 ones become UTF-8', () => {
    const names = readdirSync(SEED).filter((n) => rulesetFileTemplate(n) !== null);
    expect(names).toHaveLength(95);
    for (const n of names) {
      const text = rulesetText(readFileSync(resolve(SEED, n)));
      expect(text, n).not.toContain('\uFFFD');
      expect(text, n).not.toContain('\r');
    }
    expect(rulesetText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe('café');
    expect(rulesetText(new TextEncoder().encode('\uFEFFcafé\r\nnext'))).toBe('café\nnext');
  });

  it('plans: loads each file into its template, skips the orphans, lists the rest', () => {
    const files = ['01_ruleset.txt', '02_ruleset.txt', '33_ruleset.txt', '500_ruleset.txt', 'template.txt', '1_ruleset.txt'];
    const plan = planLoad(files, [
      { id: 1, hasRuleset: false },
      { id: 2, hasRuleset: true },
      { id: 3, hasRuleset: false },
      { id: 4, hasRuleset: true },
    ]);
    expect([...plan.load]).toEqual([[1, '01_ruleset.txt'], [2, '02_ruleset.txt']]);
    expect(plan.skipped).toEqual(['33_ruleset.txt']);
    expect(plan.noTemplate).toEqual(['500_ruleset.txt']);
    expect(plan.other).toEqual(['1_ruleset.txt', 'template.txt']);
    expect(plan.noFile).toEqual([3]);
    expect(ORPHAN_RULESETS).toEqual([33, 89, 151, 247]);
  });
});

describe('the rules post of a new game', () => {
  const at = (s: string) => Temporal.PlainDateTime.from(s).toZonedDateTime('America/Chicago');

  it('words clock times and lengths', () => {
    expect([clockText('00:05'), clockText('09:00'), clockText('12:30'), clockText('16:00'), clockText('23:59')]).toEqual(['12:05 AM', '9:00 AM', '12:30 PM', '4:00 PM', '11:59 PM']);
    expect([lengthText(30), lengthText(60), lengthText(61), lengthText(150)]).toEqual(['30 minutes', '1 hour', '1 hour 1 minute', '2 hours 30 minutes']);
    expect([tieBreakText('lhv'), tieBreakText('lhlv')]).toEqual(['longest held vote', 'longest held last vote']);
  });

  it('a Standard game: the rule set filled in, the notice, the settings, starts when full', () => {
    const post = rulesPost('Kill at <daykill>; night <night>; <tiebreaker>.', {
      tieBreak: 'lhv',
      deadlines: { speed: 'Standard', dusk: '16:00', dawn: '09:00' },
      start: null,
      weekends: true,
    });
    expect(post).toBe(
      'Kill at 4:00 PM; night 9:00 AM; longest held vote.' +
        GAME_NOTICE +
        '\nr{[b]Important Information:[/b]\nTiebreaker: longest held vote\nDusk: 4:00 PM\nDawn: 9:00 AM\nWeekend Policy: This game will run over the weekend.\n}r\n' +
        '\n[b]This game will start when full.[/b]\n',
    );
  });

  it('a Fast game with a start time; a Standard one with a start date', () => {
    const fast = rulesPost('<lynch>', { tieBreak: 'lhlv', deadlines: { speed: 'Fast', dayMinutes: 120, nightMinutes: 45 }, start: at('2027-01-08T19:05'), weekends: false });
    expect(fast).toMatch(/^2 hours after Dawn/);
    expect(fast).toContain('This is a Fast game.\nDay length: 2 hours\nNight length: 45 minutes\nWeekend Policy: This game will not run over the weekend.');
    expect(fast).toContain("[b]This game will not start until Fri. Jan 8, 2027 at 7:05 PM. If it isn't full by then, it will start as soon as it is full.[/b]");
    const std = rulesPost('', { tieBreak: 'lhlv', deadlines: { speed: 'Standard', dusk: '16:00', dawn: '09:00' }, start: at('2027-01-08T19:05'), weekends: false });
    expect(std).toContain('[b]This game will not start until Fri. Jan 8, 2027. If');
    expect(std).not.toMatch(/cassy|lynch/i);
  });
});
