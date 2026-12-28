// Automod step 6: the rules that start a game and keep its clock (no
// database): dealing roles, Night 0, phase ends, early dawn and dusk, and
// sign-up.
import { describe, expect, it } from 'vitest';
import { dealRoles, NO_N0_VIEW, startGame } from '../../../src/automod/rules/assign.ts';
import { actionsFor, seatRole } from '../../../src/automod/rules/model.ts';
import {
  dawnText,
  deadlineText,
  duskText,
  earlyDawn,
  earlyDusk,
  minimumLength,
  night0Text,
  phaseEnd,
  phaseStart,
  type ScheduleGame,
} from '../../../src/automod/rules/schedule.ts';
import { confirmMail, NO_PLAYERS_TEXT, signupStep, timeToStart, type SignupGame } from '../../../src/automod/rules/signup.ts';
import { viewHits, viewText } from '../../../src/automod/rules/views.ts';
import type { DayTally, TallyVote } from '../../../src/votes/tally.ts';
import { fixed, role, seatsFor, seeded, starterTemplate } from './rules-helpers.ts';

const TZ = 'America/Chicago';
const at = (s: string) => Temporal.PlainDateTime.from(s).toZonedDateTime(TZ);
const H = 3600;
const seats9 = Array.from({ length: 9 }, (_, i) => ({ id: 101 + i, userId: 2001 + i, name: `Player${i + 1}` }));

describe('dealing roles', () => {
  it('deals every set its count, each role once, spare roles at random (bug 9)', () => {
    const t = starterTemplate();
    const spares = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const deal = dealRoles(t, seats9.map((s) => s.id), seeded(seed));
      expect(deal.map((d) => d.seatId).sort()).toEqual(seats9.map((s) => s.id));
      const roles = deal.map((d) => d.roleId);
      expect(new Set(roles).size).toBe(9);
      expect(roles.filter((r) => r <= 8).length).toBe(8);
      spares.add(roles.find((r) => r > 8)!);
    }
    expect([...spares].sort((a, b) => a - b)).toEqual([9, 10]);
  });

  it('refuses a template that doesn’t fit the seats', () => {
    expect(() => dealRoles(starterTemplate(), [1, 2, 3], seeded(1))).toThrow(/9 roles for 3 seats/);
    expect(() => dealRoles(starterTemplate({ playerSets: [8, 3] }), [1, 2], seeded(1))).toThrow(/set 2 draws 3/);
  });
});

describe('starting a game', () => {
  it('gives actions, attributes, Tough lives and the notices', () => {
    const t = starterTemplate();
    // Find a seed that deals the Tough villager (role 9).
    let seed = 1;
    while (!dealRoles(t, seats9.map((s) => s.id), seeded(seed)).some((d) => d.roleId === 9)) seed++;
    const out = startGame(t, seats9, seeded(seed));
    const tough = out.dealt.find((d) => d.roleId === 9)!;
    expect(tough).toMatchObject({ attributes: ['Tough'], toughLives: 1, modComment: 'Tough', actions: { actions: [], targets: 'none' } });
    expect(out.notices).toContainEqual({ seatId: tough.seatId, text: 'You have a Tough attribute.' });
    const wolves = out.dealt.filter((d) => d.roleId <= 2);
    expect(out.groupRooms).toEqual([{ group: 'Wolves', seatIds: wolves.map((w) => w.seatId).sort((a, b) => a - b) }]);
    for (const w of wolves) expect(out.notices.filter((n) => n.seatId === w.seatId).map((n) => n.text)).toEqual([expect.stringMatching(/^Use the game order form/)]);
    // The sorcerer knows the wolves.
    const sorcerer = out.dealt.find((d) => d.roleId === 4)!;
    const names = wolves.map((w) => seats9.find((s) => s.id === w.seatId)!.name);
    const knows = out.notices.filter((n) => n.seatId === sorcerer.seatId).at(-1)!.text;
    expect(knows.split('\n').sort()).toEqual(names.map((n) => `${n} is a Werewolf.`).sort());
    expect(out.opensAt).toBe('night0');
    // No random N0 views without randomN0.
    expect(out.notices.some((n) => /is (not )?a Werewolf\.$/.test(n.text) && n.seatId === out.dealt.find((d) => d.roleId === 3)!.seatId)).toBe(false);
  });

  it('a hidden Brutal: a Brutal Kill on living players, no notice, the moderator still sees it', () => {
    const t = starterTemplate();
    let seed = 1;
    while (!dealRoles(t, seats9.map((s) => s.id), seeded(seed)).some((d) => d.roleId === 10)) seed++;
    const out = startGame(t, seats9, seeded(seed));
    const brutal = out.dealt.find((d) => d.roleId === 10)!;
    expect(brutal).toMatchObject({ modComment: 'Brutal', toughLives: 0, actions: { actions: ['Brutal Kill'], targets: 'alive' } });
    expect(out.notices.filter((n) => n.seatId === brutal.seatId).map((n) => n.text)).toEqual([expect.stringMatching(/^Use the game order form/)]);
  });

  it('random N0 views: not of the excluded roles nor a Tinker; the game opens at Day 1', () => {
    const t = starterTemplate({ randomN0: true });
    for (let seed = 1; seed <= 30; seed++) {
      const out = startGame(t, seats9, seeded(seed));
      expect(out.opensAt).toBe('day1');
      const seer = out.dealt.find((d) => d.roleId === 3)!;
      const view = out.notices.filter((n) => n.seatId === seer.seatId).at(-1)!.text;
      // The seer's view never lands on a wolf, so it always says "not".
      expect(view).toMatch(/^Player\d is not a Werewolf\.$/);
    }
  });

  it('a random N0 view never lands on the viewer; with no one else to view, a notice says so', () => {
    // The seer excludes villagers only: without the rule it could see itself.
    const t = starterTemplate({
      randomN0: true,
      roles: starterTemplate().roles.map((r) => (r.id === 3 ? { ...r, n0View: { kind: 'random' as const, exclude: ['villager' as const] } } : r)),
    });
    for (let seed = 1; seed <= 60; seed++) {
      const out = startGame(t, seats9, seeded(seed));
      const seer = out.dealt.find((d) => d.roleId === 3)!;
      const name = seats9.find((s) => s.id === seer.seatId)!.name;
      const view = out.notices.filter((n) => n.seatId === seer.seatId).at(-1)!.text;
      expect(view.startsWith(`${name} `)).toBe(false);
    }
    // Two seats: a seer that excludes the wolf has no one left.
    const two = starterTemplate({
      players: 2,
      playerSets: [2],
      randomN0: true,
      roles: [role({ id: 1, role: 'werewolf', side: 'Evil' }), role({ id: 3, role: 'seer', n0View: { kind: 'random', exclude: ['werewolf'] }, view: { hits: ['werewolf'], show: { kind: 'role' } } })],
    });
    const out = startGame(two, seats9.slice(0, 2), seeded(1));
    const seer = out.dealt.find((d) => d.roleId === 3)!;
    expect(out.notices).toContainEqual({ seatId: seer.seatId, text: NO_N0_VIEW });
  });

  it('the random Tinker and White Hat can land on any villager, the last included (bug 10)', () => {
    const t = starterTemplate({ randomTinker: true, randomWhiteHat: true });
    const tinkered = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const out = startGame(t, seats9, seeded(seed));
      const villagers = out.dealt.filter((d) => [7, 8, 9, 10].includes(d.roleId));
      const withTinker = villagers.filter((v) => v.attributes.includes('Tinker'));
      expect(withTinker).toHaveLength(1);
      expect(villagers.filter((v) => v.attributes.includes('White Hat'))).toHaveLength(1);
      expect(out.notices.some((n) => /Tinker|White Hat/.test(n.text))).toBe(false); // hidden
      tinkered.add(withTinker[0]!.roleId);
    }
    expect(tinkered.size).toBeGreaterThanOrEqual(3);
  });
});

describe('a seat’s role and views', () => {
  const t = starterTemplate();
  const seats = seatsFor(t, [1, 2, 3, 4, 5, 6, 7, 8, 9]);

  it('a promoted seat acts as its new role and keeps its side; parity by keepParityOnPromotion', () => {
    const promoted = { ...seats[7]!, promotedId: 1 };
    expect(seatRole(promoted, t)).toMatchObject({ key: 'werewolf', side: 'Good', parity: true });
    const keeps = starterTemplate({ roles: t.roles.map((r) => (r.id === 8 ? { ...r, keepParityOnPromotion: true } : r)) });
    expect(seatRole(promoted, keeps)).toMatchObject({ key: 'werewolf', parity: false });
  });

  it('views see the dealt role; a Tinker turns hit and miss round, but not a view of everyone (bug 1)', () => {
    const seer = t.roles[2]!;
    expect(viewText(seer, seats[0]!, t)).toBe('P1 is a Werewolf.');
    expect(viewText(seer, seats[6]!, t)).toBe('P7 is not a Werewolf.');
    const tinker = { ...seats[6]!, attributes: ['Tinker' as const] };
    expect(viewText(seer, tinker, t)).toBe('P7 is a Werewolf.');
    expect(viewHits({ hits: 'all', show: { kind: 'role' } }, tinker, t)).toBe(true);
    expect(viewText(t.roles[4]!, tinker, t)).toBe('P7 is a Villager.');
    expect(viewText(t.roles[4]!, { ...seats[2]!, promotedId: 1 }, t)).toBe('P3 is a Seer.');
  });

  it('words each kind of view', () => {
    const v = (show: NonNullable<ReturnType<typeof role>['view']>['show'], hits: 'all' | ['werewolf'] = ['werewolf']) => role({ role: 'seer', view: { hits, show } });
    expect(viewText(v({ kind: 'side' }), seats[0]!, t)).toBe('P1 is Evil.');
    expect(viewText(v({ kind: 'side' }), seats[6]!, t)).toBe("You cannot determine P7's side.");
    expect(viewText(v({ kind: 'role' }), seats[6]!, t)).toBe("You cannot determine P7's role.");
    expect(viewText(v({ kind: 'text', text: 'evil' }), seats[6]!, t)).toBe('P7 is not evil.');
    expect(viewText(v({ kind: 'role' }), seats[3]!, t)).toBe("You cannot determine P4's role.");
    expect(viewText(v({ kind: 'named', role: 'aux_seer' }), seats[0]!, t)).toBe('P1 is an Aux Seer.');
  });

  it('actionsFor: Brutal adds a Brutal Kill on living players', () => {
    expect(actionsFor(t.roles[4]!, ['Brutal'])).toEqual({ actions: ['View', 'Brutal Kill'], targets: 'alive', group: null });
    expect(actionsFor(t.roles[0]!, [])).toEqual({ actions: ['Kill'], targets: 'alive', group: 'Wolves' });
  });
});

describe('the clock', () => {
  // Day kill at 5:01 PM, night deadline at 9:01 AM: nights of 16 hours.
  const std: ScheduleGame = { speed: 'Standard', dayKillAt: 17 * H + 60, nightAt: 9 * H + 60, dayLength: 0, nightLength: 0, weekends: true };

  it('minimum lengths: the night gap; a day of 18 hours or 24 less the night', () => {
    expect(minimumLength(std, 'night')).toBe(16 * H);
    expect(minimumLength(std, 'day')).toBe(8 * H);
    expect(minimumLength({ ...std, nightAt: 21 * H }, 'day')).toBe(18 * H);
    expect(minimumLength({ ...std, speed: 'Fast', dayLength: 2 * H, nightLength: H }, 'night')).toBe(H);
  });

  it('a Standard dusk: the next day kill time, a day later when too soon', () => {
    // Wednesday 2027-01-06.
    expect(phaseEnd(std, 'day', at('2027-01-06T08:05:30')).toString()).toBe(at('2027-01-06T17:01').toString());
    expect(phaseEnd(std, 'day', at('2027-01-06T10:00')).toString()).toBe(at('2027-01-07T17:01').toString());
    expect(phaseEnd(std, 'night', at('2027-01-06T17:01')).toString()).toBe(at('2027-01-07T09:01').toString());
    expect(phaseEnd(std, 'night', at('2027-01-07T08:00')).toString()).toBe(at('2027-01-08T09:01').toString());
  });

  it('a late change is timed from its deadline; an early one from now', () => {
    const due = at('2027-01-06T17:01');
    // Two minutes late from now would be under 16 hours: a day longer.
    expect(phaseEnd(std, 'night', at('2027-01-06T17:03')).toString()).toBe(at('2027-01-08T09:01').toString());
    expect(phaseStart(at('2027-01-06T17:03'), due).toString()).toBe(due.toString());
    expect(phaseEnd(std, 'night', phaseStart(at('2027-01-06T17:03'), due)).toString()).toBe(at('2027-01-07T09:01').toString());
    expect(phaseStart(at('2027-01-06T15:00'), due).toString()).toBe(at('2027-01-06T15:00').toString());
    expect(phaseStart(at('2027-01-06T15:00'), null).toString()).toBe(at('2027-01-06T15:00').toString());
  });

  it('a Fast game: its lengths', () => {
    const fast = { ...std, speed: 'Fast' as const, dayLength: 2 * H, nightLength: 30 * 60 };
    expect(phaseEnd(fast, 'day', at('2027-01-06T10:00:45')).toString()).toBe(at('2027-01-06T12:00').toString());
    expect(phaseEnd(fast, 'night', at('2027-01-06T23:50')).toString()).toBe(at('2027-01-07T00:20').toString());
  });

  it('games that skip weekends end on Monday, from Saturday or Sunday (bug 11)', () => {
    const wk = { ...std, weekends: false };
    // Friday afternoon dusk → Saturday morning dawn → Monday.
    expect(phaseEnd(wk, 'night', at('2027-01-08T17:01')).toString()).toBe(at('2027-01-11T09:01').toString());
    // Saturday dusk → Sunday dawn → Monday (it was Tuesday).
    expect(phaseEnd(wk, 'night', at('2027-01-09T17:01')).toString()).toBe(at('2027-01-11T09:01').toString());
    expect(phaseEnd(std, 'night', at('2027-01-09T17:01')).toString()).toBe(at('2027-01-10T09:01').toString());
  });

  it('clock time across daylight saving', () => {
    const fast = { ...std, speed: 'Fast' as const, dayLength: 12 * H, nightLength: 12 * H };
    expect(phaseEnd(fast, 'day', at('2027-03-13T20:00')).toString()).toBe(at('2027-03-14T08:00').toString());
  });

  it('the posts and the deadline words', () => {
    expect(deadlineText(at('2027-01-05T16:01'))).toBe('Tue. Jan 5, 2027 at 4:01 PM');
    expect(deadlineText(at('2027-01-05T00:09'))).toBe('Tue. Jan 5, 2027 at 12:09 AM');
    expect(deadlineText(at('2027-01-05T12:00'))).toBe('Tue. Jan 5, 2027 at 12:00 PM');
    expect(dawnText(at('2027-01-05T17:01'))).toBe('[b][Dawn][/b]\nDusk will be at Tue. Jan 5, 2027 at 5:01 PM.\n');
    expect(duskText(at('2027-01-06T09:01'))).toBe(
      "[b][Dusk][/b]\nDawn will be at Wed. Jan 6, 2027 at 9:01 AM.\n\nr{Please don't post until your moderator has posted the results of the day actions.}r\n",
    );
    expect(night0Text(at('2027-01-06T09:01'))).toMatch(/^It is Night 0\..*Dawn will be posted Wed\. Jan 6, 2027 at 9:01 AM$/);
  });

  it('early dawn: every living seat locked', () => {
    const t = starterTemplate();
    const seats = seatsFor(t, [1, 2, 3], [{ locked: true }, { locked: true }, { alive: false }]);
    expect(earlyDawn(seats)).toBe(true);
    expect(earlyDawn(seatsFor(t, [1, 2], [{ locked: true }]))).toBe(false);
  });
});

describe('early dusk', () => {
  const vote = (id: number, over: Partial<TallyVote> = {}): TallyVote => ({ id, isPlayer: true, name: `V${id}`, voteNumber: id, unvoted: false, nightfall: false, ...over });
  const tally = (lines: [number | null, TallyVote[]][], notVoting = 0): DayTally => ({
    day: 2,
    byVotee: lines.map(([id, votes]) => ({ id, isPlayer: id !== null, name: id === null ? 'nightfall' : `P${id}`, count: votes.filter((v) => !v.unvoted).length, votes })),
    byVoter: [],
    notVoting: Array.from({ length: notVoting }, (_, i) => ({ id: 900 + i, name: `N${i}` })),
  });

  it('everyone on nightfall: dusk', () => {
    expect(earlyDusk(tally([[5, [vote(1, { nightfall: true }), vote(2, { nightfall: true })]]]), 'lhv')).toBe(true);
  });

  it('lhlv: at least as many as the rest; lhv: more', () => {
    const t = tally([
      [5, [vote(1, { nightfall: true }), vote(2, { nightfall: true })]],
      [6, [vote(3, { nightfall: true })]],
      [7, [vote(4)]],
    ]);
    expect(earlyDusk(t, 'lhlv')).toBe(true);
    expect(earlyDusk(t, 'lhv')).toBe(false);
    expect(earlyDusk(tally([[5, [vote(1, { nightfall: true }), vote(2, { nightfall: true })]]], 2), 'lhlv')).toBe(true);
    expect(earlyDusk(tally([[5, [vote(1, { nightfall: true }), vote(2, { nightfall: true })]]], 3), 'lhlv')).toBe(false);
  });

  it('taken-back nightfall votes don’t count (bug 13)', () => {
    const t = tally([
      [5, [vote(1, { nightfall: true }), vote(2, { nightfall: true, unvoted: true }), vote(3, { nightfall: true, unvoted: true })]],
      [7, [vote(4)]],
    ]);
    expect(earlyDusk(t, 'lhlv')).toBe(true);
    const t2 = tally([[5, [vote(1, { nightfall: true }), vote(2, { nightfall: true, unvoted: true })]], [7, [vote(4), vote(5)]]]);
    expect(earlyDusk(t2, 'lhlv')).toBe(false);
  });

  it('a non-player line leading counts no nightfall votes', () => {
    const t = tally([[null, [vote(1, { nightfall: true }), vote(2, { nightfall: true })]], [5, [vote(3)]]]);
    expect(earlyDusk(t, 'lhlv')).toBe(false);
  });
});

describe('sign-up', () => {
  const now = Temporal.Instant.from('2027-01-10T18:00:00Z');
  const ago = (hours: number) => now.subtract({ hours });
  const game: SignupGame = { maxPlayers: 3, speed: 'Standard', startAt: null, createdAt: ago(24 * 30) };

  it('removes the unconfirmed after 24 hours and asks those checked a week ago', () => {
    const out = signupStep(game, [
      { id: 1, checkedAt: ago(25), asked: true },
      { id: 2, checkedAt: ago(23), asked: true },
      { id: 3, checkedAt: ago(24 * 7), asked: false },
      { id: 4, checkedAt: ago(24 * 6), asked: false },
    ], now);
    expect(out).toEqual({ remove: [1], ask: [3], cancel: false, start: false });
  });

  it('starts when the confirmed fill the game and the start time has passed', () => {
    const seats = [1, 2, 3].map((id) => ({ id, checkedAt: ago(1), asked: false }));
    expect(signupStep(game, seats, now).start).toBe(true);
    expect(signupStep(game, seats.slice(0, 2), now).start).toBe(false);
    expect(signupStep(game, [...seats.slice(0, 2), { id: 3, checkedAt: ago(1), asked: true }], now).start).toBe(false);
    expect(signupStep({ ...game, startAt: at('2027-01-11T08:00') }, seats, now).start).toBe(false);
  });

  it('start time: a Standard game from its start date’s midnight, a Fast game at its minute', () => {
    const noon = Temporal.Instant.from('2027-01-11T18:00:00Z'); // 12:00 Central
    expect(timeToStart({ ...game, startAt: at('2027-01-11T23:00') }, noon)).toBe(true);
    expect(timeToStart({ ...game, speed: 'Fast', startAt: at('2027-01-11T23:00') }, noon)).toBe(false);
    expect(timeToStart({ ...game, speed: 'Fast', startAt: at('2027-01-11T12:00:30') }, noon)).toBe(true);
  });

  it('cancels a game no one has joined in a week (bug 19)', () => {
    expect(signupStep(game, [], now).cancel).toBe(true);
    expect(signupStep({ ...game, createdAt: ago(24 * 6) }, [], now).cancel).toBe(false);
    expect(signupStep(game, [{ id: 1, checkedAt: ago(30), asked: true }], now)).toEqual({ remove: [1], ask: [], cancel: true, start: false });
  });

  it('the words say Cassandra, never Cassy or lynch', () => {
    const mail = confirmMail('Wolf Game', 123);
    expect(mail.body).toContain('https://cassandrawerewolf.com/game/123');
    for (const text of [mail.subject, mail.body, NO_PLAYERS_TEXT, dawnText(at('2027-01-05T17:01')), duskText(at('2027-01-05T17:01'))]) {
      expect(text).not.toMatch(/cassy|lynch/i);
    }
  });
});
