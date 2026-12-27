// Automod step 5: the fixed texts and the rule set load's plan, on the
// repo's seed rule set files (read only).
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertOldRuleset, ORPHAN_RULESETS, planLoad, rulesetFileTemplate, rulesetReview, rulesetText } from '../../../src/automod/rulesets.ts';
import { unknownPlaceholders } from 'cassy-shared/automod';
import { clockText, fillRuleset, GAME_NOTICE, lengthText, rulesPost, STARTER_RULESET, tieBreakText } from '../../../src/automod/texts.ts';

const SEED = resolve(import.meta.dirname, '../../../../werewolf/automod/rulesets');

describe('the texts', () => {
  it('say Cassandra and day kill, never Cassy or lynch, and name no former contacts', () => {
    for (const text of [STARTER_RULESET, GAME_NOTICE]) {
      expect(text).not.toMatch(/cassy|lynch|beta|melsana|jmilum/i);
    }
    for (const p of ['{{dusk}}', '{{dawn}}', '{{tiebreaker}}']) expect(STARTER_RULESET).toContain(p);
    expect(STARTER_RULESET).toContain('Dusk is at {{dusk}}.');
    expect(STARTER_RULESET).toContain('Dawn is at {{dawn}}. Any night actions not set by dawn are forfeit.');
    expect(unknownPlaceholders(STARTER_RULESET)).toEqual([]);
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

  it('fills {{dusk}}, {{dawn}}, {{tiebreaker}} every time, in any case, spaces allowed; leaves anything else', () => {
    const v = { dusk: '5:01 PM BGG time', dawn: '9:01 AM BGG time', tiebreaker: 'longest held vote' };
    expect(fillRuleset('{{dusk}} {{DUSK}} {{ dawn }} {{Dawn}} {{tiebreaker}}', v)).toBe('5:01 PM BGG time 5:01 PM BGG time 9:01 AM BGG time 9:01 AM BGG time longest held vote');
    expect(fillRuleset('<lynch> <night> {{night}} {dusk} r{red}r', v)).toBe('<lynch> <night> {{night}} {dusk} r{red}r');
    expect(fillRuleset('a $& b', v)).toBe('a $& b');
    expect(fillRuleset('{{dusk}}', { ...v, dusk: '$&$1' })).toBe('$&$1');
  });

  it('names the {{…}} that aren\'t placeholders, each once', () => {
    expect(unknownPlaceholders('{{dusk}} {{dusks}} {{ night }} {{dusks}} {{TieBreaker}} {single}')).toEqual(['dusks', 'night']);
    expect(unknownPlaceholders('{{}}')).toEqual(['']);
  });

  it('stays fast on a long run of spaces after "{{" with no closing braces (CodeQL: polynomial regex)', () => {
    const v = { dusk: '5:01 PM BGG time', dawn: '9:01 AM BGG time', tiebreaker: 'longest held vote' };
    const slow = '{{{{' + '\t'.repeat(50_000);
    const started = performance.now();
    expect(fillRuleset(slow, v)).toBe(slow);
    expect(unknownPlaceholders(slow)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(200);
    expect(fillRuleset('{{\t dusk \t}}', v)).toBe('5:01 PM BGG time');
  });
});

describe('converting an old rule set', () => {
  it('placeholders, with the " BGG time" after one dropped; the deadline called dusk', () => {
    expect(convertOldRuleset('Lynch time is <lynch> BGG time. Orders by <NIGHT> BGG Time; ties: <tiebreaker>. Lynch: <lynch>'))
      .toBe('Dusk is at {{dusk}}. Orders by {{dawn}}; ties: {{tiebreaker}}. Dusk: {{dusk}}');
    expect(convertOldRuleset('Lynch Time=<lynch>; - lynch deadline - <lynch>; at lynch time the; the lynch time is set; Dusk time is <lynch> BGG time'))
      .toBe('Dusk={{dusk}}; - dusk deadline - {{dusk}}; at dusk the; the dusk is set; Dusk is at {{dusk}}');
  });

  it('"lynch" in each form, in the case typed', () => {
    expect(convertOldRuleset('[b]Lynch Rules:[/b] the lynched player; lynches and nightkills; Lynchtime; LYNCH; to lynch somebody; Lynch, hide or kill; Lynch and kill'))
      .toBe('[b]Day Kill Rules:[/b] the day killed player; day kills and nightkills; Dusk; DAY KILL; to day kill somebody; Day kill, hide or kill; Day kill and kill');
    expect(convertOldRuleset('Lynching')).toBe('Day killing');
    expect(convertOldRuleset('clynch lynchpin')).toBe('clynch lynchpin');
  });

  it('HTML becomes BBCode; a <br> ending a line goes, any other becomes a line break', () => {
    expect(convertOldRuleset('<b><u>Evil</u></b><br>\n<I>x</I><br><br>\nend<br>')).toBe('[b][u]Evil[/u][/b]\n[i]x[/i]\n\nend');
  });

  it('every seed rule set: nothing old left, the same whole or line by line', () => {
    const files = readdirSync(SEED).filter((n) => rulesetFileTemplate(n) !== null);
    for (const n of files) {
      const text = rulesetText(readFileSync(resolve(SEED, n)));
      const now = convertOldRuleset(text);
      expect(now, n).not.toMatch(/lynch|<(night|tiebreaker|br|\/?[bui])>/i);
      expect(now, n).not.toMatch(/\}\}[ \t]+BGG[ \t]+time/i);
      expect(unknownPlaceholders(now), n).toEqual([]);
      expect(text.split('\n').map(convertOldRuleset).join('\n'), n).toBe(now);
    }
  });

  it('the review lists each changed line, old and new, in a diff block', () => {
    const md = rulesetReview([
      { name: '07_ruleset.txt', text: 'Rules\nLynch time is <lynch> BGG time.\n<b>A</b><br>B' },
      { name: '08_ruleset.txt', text: 'Nothing to change' },
    ]);
    expect(md).toContain('1 of 2 rule sets change, 2 lines in all.');
    expect(md).toContain('## 07_ruleset.txt (template 7)\n\n```diff\n@@ line 2 @@\n- Lynch time is <lynch> BGG time.\n+ Dusk is at {{dusk}}.\n@@ line 3 @@\n- <b>A</b><br>B\n+ [b]A[/b]\n+ B\n```');
    expect(md).not.toContain('08_ruleset');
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
    const post = rulesPost('Dusk is {{dusk}}. Dawn is {{dawn}}. Ties: {{tiebreaker}}.', {
      tieBreak: 'lhv',
      deadlines: { speed: 'Standard', dusk: '16:00', dawn: '09:00' },
      start: null,
      weekends: true,
    });
    expect(post).toBe(
      'Dusk is 4:00 PM BGG time. Dawn is 9:00 AM BGG time. Ties: longest held vote.' +
        GAME_NOTICE +
        '\nr{[b]Important Information:[/b]\nTiebreaker: longest held vote\nDusk: 4:00 PM BGG time\nDawn: 9:00 AM BGG time\nWeekend Policy: This game will run over the weekend.\n}r\n' +
        '\n[b]This game will start when full.[/b]\n',
    );
  });

  it('a Fast game with a start time; a Standard one with a start date', () => {
    const fast = rulesPost('Dusk is {{dusk}}. Dawn is {{dawn}}.', { tieBreak: 'lhlv', deadlines: { speed: 'Fast', dayMinutes: 120, nightMinutes: 45 }, start: at('2027-01-08T19:05'), weekends: false });
    expect(fast).toMatch(/^Dusk is 2 hours after dawn\. Dawn is 45 minutes after dusk\./);
    expect(fast).toContain('This is a Fast game.\nDay length: 2 hours\nNight length: 45 minutes\nWeekend Policy: This game will not run over the weekend.');
    expect(fast).toContain("[b]This game will not start until Fri. Jan 8, 2027 at 7:05 PM. If it isn't full by then, it will start as soon as it is full.[/b]");
    const std = rulesPost('', { tieBreak: 'lhlv', deadlines: { speed: 'Standard', dusk: '16:00', dawn: '09:00' }, start: at('2027-01-08T19:05'), weekends: false });
    expect(std).toContain('[b]This game will not start until Fri. Jan 8, 2027. If');
    expect(std).not.toMatch(/cassy|lynch/i);
  });
});
