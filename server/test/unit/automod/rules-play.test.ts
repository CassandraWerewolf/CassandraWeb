// Automod step 7: the rules of play (no database): witches, views at dawn,
// the night kill, the day kill, promotion, reveals, the end of the game and
// the activity check.
import { describe, expect, it } from 'vitest';
import { inactiveSeats } from '../../../src/automod/rules/activity.ts';
import { blockedSeats, ORDERS_LOCKED } from '../../../src/automod/rules/blocks.ts';
import { dayKill, NO_DAY_KILL } from '../../../src/automod/rules/daykill.ts';
import type { RuleOrder, RuleSeat, RuleTemplate } from '../../../src/automod/rules/model.ts';
import { killTargets, NO_NIGHT_DEATH, nightKill } from '../../../src/automod/rules/night.ts';
import { promotionFor } from '../../../src/automod/rules/promotion.ts';
import { revealText } from '../../../src/automod/rules/reveal.ts';
import { dawnViews, NO_PRIEST_VIEW, NO_VIEW_ORDER, VIEW_BLOCKED } from '../../../src/automod/rules/views.ts';
import { gameEnd } from '../../../src/automod/rules/win.ts';
import type { DayTally, TallyVote } from '../../../src/votes/tally.ts';
import { activityFixture, fixed, role, seatsFor } from './rules-helpers.ts';

const wolf = { role: 'werewolf', side: 'Evil', targets: 'alive', action: 'Kill', group: 'Wolves', parity: true } as const;

/**
 * Thirteen roles, seat n plays role n.
 *
 * @param over - template settings to change
 * @returns the template
 */
function playTemplate(over: Partial<RuleTemplate> = {}): RuleTemplate {
  return {
    players: 13,
    playerSets: [13],
    roleReveal: false,
    randomN0: false,
    priest: 'all',
    randomTinker: false,
    randomWhiteHat: false,
    roles: [
      role({ id: 1, ...wolf }),
      role({ id: 2, ...wolf }),
      role({ id: 3, role: 'seer', targets: 'alive', action: 'View', view: { hits: ['werewolf'], show: { kind: 'named', role: 'werewolf' } } }),
      role({ id: 4, role: 'witch', side: 'Evil', targets: 'alive', action: 'Block' }),
      role({ id: 5, role: 'bodyguard', targets: 'alive', action: 'Guard' }),
      role({ id: 6, role: 'martyr', targets: 'alive', action: 'Protect' }),
      role({ id: 7, role: 'priest', view: { hits: 'all', show: { kind: 'role' } } }),
      role({ id: 8, role: 'hunter' }),
      role({ id: 9, role: 'villager', attribute: 'Tough' }),
      role({ id: 10, role: 'vigilante', attribute: 'Brutal', targets: 'alive' }),
      role({ id: 11, role: 'latent_seer', promoteOnDeathOf: ['seer'] }),
      role({ id: 12, role: 'random_role_seer', side: 'Evil', view: { hits: ['seer'], show: { kind: 'named', role: 'seer' } } }),
      role({ id: 13, role: 'white_hat', revealAs: { kind: 'side' } }),
      // Spare roles for single tests.
      role({ id: 14, role: 'witch', side: 'Evil', targets: 'alive', action: 'Block' }),
      role({ id: 15, role: 'aux_seer', targets: 'alive', action: 'View', view: { hits: ['sorcerer'], show: { kind: 'role' } } }),
      role({ id: 16, role: 'wolf_cub', side: 'Evil', promoteOnDeathOf: ['werewolf'], parity: true }),
    ],
    ...over,
  };
}

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const seats = (t: RuleTemplate, over: Partial<RuleSeat>[] = [], roles = ALL) =>
  seatsFor(t, roles, over).map((s, i) => (s.attributes.includes('Tough') && over[i]?.toughLives === undefined ? { ...s, toughLives: 1 } : s));
let clock = 0;
const order = (seatId: number, action: string, targetSeat: number | null, day: number, at = ++clock): RuleOrder => ({ seatId, action, targetSeat, day, at });
const dead = (n: number): Partial<RuleSeat>[] => Object.assign([], { [n - 1]: { alive: false } });

describe('witches', () => {
  const t = playTemplate();

  it('a living witch blocks her target', () => {
    expect([...blockedSeats(t, seats(t), [order(4, 'Block', 3, 2)], 2)]).toEqual([3]);
    expect([...blockedSeats(t, seats(t, dead(4)), [order(4, 'Block', 3, 2)], 2)]).toEqual([]);
  });

  it('not the same seat two nights running; a cancel stops the block', () => {
    expect([...blockedSeats(t, seats(t), [order(4, 'Block', 3, 1), order(4, 'Block', 3, 2)], 2)]).toEqual([]);
    expect([...blockedSeats(t, seats(t), [order(4, 'Block', 3, 0), order(4, 'Block', 3, 1)], 1)]).toEqual([3]);
    expect([...blockedSeats(t, seats(t), [order(4, 'Block', 3, 2), order(4, 'Block', null, 2)], 2)]).toEqual([]);
  });

  it('a blocked witch blocks nothing; two witches blocking each other are both blocked', () => {
    const roles = [...ALL.slice(0, 12), 14];
    const s = seats(t, [], roles); // seat 13 is the second witch
    expect([...blockedSeats(t, s, [order(13, 'Block', 4, 2), order(4, 'Block', 3, 2)], 2)]).toEqual([4]);
    expect([...blockedSeats(t, s, [order(13, 'Block', 4, 2), order(4, 'Block', 13, 2)], 2)].sort()).toEqual([13, 4]);
  });

  it('a witch promoted from another role blocks too (bug 7)', () => {
    const s = seats(t, Object.assign([], { 7: { promotedId: 4 } }));
    expect([...blockedSeats(t, s, [order(8, 'Block', 3, 2)], 2)]).toEqual([3]);
  });
});

describe('views at dawn', () => {
  const t = playTemplate();

  it('the seer’s newest View order; none or a cancel; a witch’s block', () => {
    const s = seats(t);
    expect(dawnViews(t, s, [order(3, 'View', 8, 2), order(3, 'View', 1, 2)], 2)).toContainEqual({ seatId: 3, text: 'P1 is a Werewolf.' });
    expect(dawnViews(t, s, [], 2)).toContainEqual({ seatId: 3, text: NO_VIEW_ORDER });
    expect(dawnViews(t, s, [order(3, 'View', 1, 2), order(3, 'View', null, 2)], 2)).toContainEqual({ seatId: 3, text: NO_VIEW_ORDER });
    expect(dawnViews(t, s, [order(3, 'View', 1, 2), order(4, 'Block', 3, 2)], 2)).toContainEqual({ seatId: 3, text: VIEW_BLOCKED });
    expect(dawnViews(t, seats(t, dead(3)), [order(3, 'View', 1, 2)], 2).some((v) => v.seatId === 3)).toBe(false);
  });

  it('a promoted latent seer views as a seer (bug 7)', () => {
    const s = seats(t, Object.assign(dead(3), { 10: { promotedId: 3 } }));
    expect(dawnViews(t, s, [order(11, 'View', 2, 3)], 3)).toContainEqual({ seatId: 11, text: 'P2 is a Werewolf.' });
  });

  it('the Random Role Seer sees the seat Cassandra chose', () => {
    expect(dawnViews(t, seats(t), [order(12, 'View', 3, 2)], 2)).toContainEqual({ seatId: 12, text: 'P3 is a Seer.' });
    expect(dawnViews(t, seats(t), [], 2)).toContainEqual({ seatId: 12, text: NO_VIEW_ORDER });
  });

  it('a priest sees every death it was given; none: a line saying so', () => {
    const s = seats(t, Object.assign(dead(1), { 8: { alive: false } }));
    const views = dawnViews(t, s, [order(7, 'Day Kill View', 9, 2), order(7, 'Night Kill View', 1, 2)], 2).filter((v) => v.seatId === 7);
    expect(views.map((v) => v.text)).toEqual(['P9 is a Villager.', 'P1 is a Werewolf.']);
    expect(dawnViews(t, s, [], 2).filter((v) => v.seatId === 7)).toEqual([{ seatId: 7, text: NO_PRIEST_VIEW }]);
    const daykill = playTemplate({ priest: 'daykill' });
    expect(dawnViews(daykill, s, [order(7, 'Night Kill View', 1, 2)], 2).filter((v) => v.seatId === 7)).toEqual([{ seatId: 7, text: NO_PRIEST_VIEW }]);
    expect(dawnViews(playTemplate({ priest: 'choose' }), s, [], 2).some((v) => v.seatId === 7)).toBe(false);
  });
});

describe('the night kill', () => {
  const t = playTemplate();

  it('the group’s newest Kill order counts; the dead seat’s role passes on', () => {
    const out = nightKill(t, seats(t), [order(1, 'Kill', 8, 2), order(2, 'Kill', 3, 2)], 2, fixed(0));
    expect(out.killed).toEqual([3]);
    expect(out.post).toBe('[b][Killed P3][/b]\n');
    expect(out.promotions).toEqual([{ seatId: 11, promotedId: 3, actions: { actions: ['View'], targets: 'alive', group: null }, notice: "You have been promoted to P3's role.", room: null }]);
    expect(out.notices).toContainEqual({ seatId: 11, text: "You have been promoted to P3's role." });
    // Priest type "all": a view of each death at the next dawn.
    expect(out.orders).toEqual([{ seatId: 7, action: 'Night Kill View', targetSeat: 3, day: 3 }]);
  });

  it('a dead wolf’s order doesn’t count; a cancel does; Night 0 has no kill', () => {
    expect(killTargets(t, seats(t, dead(2)), [order(1, 'Kill', 8, 2), order(2, 'Kill', 3, 2)], 2)).toEqual([8]);
    const cancel = nightKill(t, seats(t), [order(1, 'Kill', 8, 2), order(2, 'Kill', null, 2)], 2, fixed(0));
    expect(cancel).toMatchObject({ killed: [], post: NO_NIGHT_DEATH });
    expect(nightKill(t, seats(t), [order(1, 'Kill', 8, 0)], 0, fixed(0))).toMatchObject({ killed: [], post: '' });
  });

  it('“No Night Death” when no one dies (bug 3)', () => {
    expect(nightKill(t, seats(t), [], 2, fixed(0)).post).toBe(NO_NIGHT_DEATH);
  });

  it('a bodyguard saves the target, but not the same seat two nights running, nor when blocked', () => {
    const kill = order(1, 'Kill', 8, 2);
    expect(nightKill(t, seats(t), [kill, order(5, 'Guard', 8, 2)], 2, fixed(0)).killed).toEqual([]);
    expect(nightKill(t, seats(t), [kill, order(5, 'Guard', 8, 1), order(5, 'Guard', 8, 2)], 2, fixed(0)).killed).toEqual([8]);
    expect(nightKill(t, seats(t), [kill, order(5, 'Guard', 8, 2), order(4, 'Block', 5, 2)], 2, fixed(0)).killed).toEqual([8]);
  });

  it('a martyr dies in the target’s place, and is the one named (bug 2)', () => {
    const out = nightKill(t, seats(t), [order(1, 'Kill', 8, 2), order(6, 'Protect', 8, 2)], 2, fixed(0));
    expect(out.killed).toEqual([6]);
    expect(out.post).toBe('[b][Killed P6][/b]\n');
  });

  it('Tough loses a life first', () => {
    const out = nightKill(t, seats(t), [order(1, 'Kill', 9, 2)], 2, fixed(0));
    expect(out).toMatchObject({ killed: [], post: NO_NIGHT_DEATH });
    expect(out.toughLives).toEqual(new Map([[9, 0]]));
    expect(out.notices).toEqual([{ seatId: 9, text: 'You were targeted for a Kill; you have 0 lives left.' }]);
    expect(nightKill(t, seats(t, Object.assign([], { 8: { toughLives: 0 } })), [order(1, 'Kill', 9, 2)], 2, fixed(0)).killed).toEqual([9]);
  });

  it('a Brutal seat’s Brutal Kill follows its death, by exact seat (bug 14); not when blocked', () => {
    const out = nightKill(t, seats(t), [order(1, 'Kill', 10, 2), order(10, 'Brutal Kill', 1, 2)], 2, fixed(0));
    expect(out.killed).toEqual([10, 1]);
    expect(out.post).toBe('[b][Killed P10][/b]\n[b][Killed P1][/b]\n');
    expect(nightKill(t, seats(t), [order(1, 'Kill', 10, 2), order(10, 'Brutal Kill', 1, 2), order(4, 'Block', 10, 2)], 2, fixed(0)).killed).toEqual([10]);
    // A Brutal Kill on a Tough seat takes a life.
    const tough = nightKill(t, seats(t), [order(1, 'Kill', 10, 2), order(10, 'Brutal Kill', 9, 2)], 2, fixed(0));
    expect(tough.killed).toEqual([10]);
    expect(tough.toughLives).toEqual(new Map([[9, 0]]));
  });

  it('two groups on the same seat kill it once', () => {
    const t2 = playTemplate({ roles: playTemplate().roles.map((r) => (r.id === 2 ? { ...r, group: 'Pack' } : r)) });
    expect(nightKill(t2, seats(t2), [order(1, 'Kill', 8, 2), order(2, 'Kill', 8, 2)], 2, fixed(0)).killed).toEqual([8]);
    expect(nightKill(t2, seats(t2), [order(1, 'Kill', 8, 2), order(2, 'Kill', 9, 2)], 2, fixed(0)).toughLives).toEqual(new Map([[9, 0]]));
  });
});

describe('the day kill', () => {
  const t = playTemplate({ roleReveal: true, priest: 'daykill' });
  const vote = (id: number, unvoted = false): TallyVote => ({ id: 1000 + id, isPlayer: true, name: `P${id}`, voteNumber: id, unvoted, nightfall: false });
  const tally = (lines: [number | null, TallyVote[]][]): DayTally => ({
    day: 2,
    byVotee: lines.map(([id, votes]) => ({ id: id === null ? null : 1000 + id, isPlayer: id !== null, name: id === null ? 'No Kill' : `P${id}`, count: votes.filter((v) => !v.unvoted).length, votes })),
    byVoter: [],
    notVoting: [],
  });

  it('the first line with votes standing dies, with its reveal; the priest gets its view', () => {
    const out = dayKill(t, seats(t), [], 2, tally([[3, [vote(1), vote(2)]], [8, [vote(5)]]]), fixed(0));
    expect(out.killed).toEqual([3]);
    expect(out.post).toBe('[b][Killed P3][/b]\nP3 was a Seer\n');
    expect(out.orders).toContainEqual({ seatId: 7, action: 'Day Kill View', targetSeat: 3, day: 2 });
    expect(out.promotions.map((p) => p.seatId)).toEqual([11]);
  });

  it('No Kill, no votes, or a player with no living seat: no day kill (bug 17)', () => {
    expect(dayKill(t, seats(t), [], 2, tally([[null, [vote(1), vote(2)]], [3, [vote(5)]]]), fixed(0)).post).toBe(NO_DAY_KILL);
    expect(dayKill(t, seats(t), [], 2, tally([[3, [vote(1, true)]]]), fixed(0)).post).toBe(NO_DAY_KILL);
    expect(dayKill(t, seats(t, dead(3)), [], 2, tally([[3, [vote(1)]]]), fixed(0))).toMatchObject({ post: NO_DAY_KILL, killed: [] });
  });

  it('Tough survives; a witch aiming at the victim is locked either way', () => {
    const out = dayKill(t, seats(t), [order(4, 'Block', 9, 2)], 2, tally([[9, [vote(1)]]]), fixed(0));
    expect(out).toMatchObject({ post: NO_DAY_KILL, killed: [], locks: [4] });
    expect(out.notices).toContainEqual({ seatId: 4, text: ORDERS_LOCKED });
    expect(dayKill(t, seats(t), [order(4, 'Block', 3, 2)], 2, tally([[3, [vote(1)]]]), fixed(0)).locks).toEqual([4]);
    expect(dayKill(t, seats(t), [order(4, 'Block', 8, 2)], 2, tally([[3, [vote(1)]]]), fixed(0)).locks).toEqual([]);
  });

  it('a Brutal victim takes its Brutal Kill target along', () => {
    const out = dayKill(t, seats(t), [order(10, 'Brutal Kill', 2, 2)], 2, tally([[10, [vote(1)]]]), fixed(0));
    expect(out.killed).toEqual([10, 2]);
    expect(out.post).toBe('[b][Killed P10][/b]\nP10 was a Vigilante\n[b][Killed P2][/b]\nP2 was a Werewolf\n');
  });

  it('the Random Role Seer views a random player whose vote for it still stands', () => {
    const t3 = tally([[3, [vote(1), vote(2)]], [12, [vote(5, true), vote(6), vote(8)]]]);
    expect(dayKill(t, seats(t), [], 2, t3, fixed(0)).orders).toContainEqual({ seatId: 12, action: 'View', targetSeat: 6, day: 2 });
    expect(dayKill(t, seats(t), [], 2, t3, fixed(0, 0.99)).orders).toContainEqual({ seatId: 12, action: 'View', targetSeat: 8, day: 2 });
    expect(dayKill(t, seats(t), [], 2, tally([[3, [vote(1)]]]), fixed(0)).orders.some((o) => o.seatId === 12)).toBe(false);
  });
});

describe('promotion', () => {
  const t = playTemplate();

  it('matches roles exactly (bug 5) and only living seats of another role', () => {
    const s = seats(t, [], [...ALL.slice(0, 12), 15]); // seat 13 is an aux seer
    expect(promotionFor(t, { ...s[12]!, alive: false }, s, fixed(0))).toBeNull();
    expect(promotionFor(t, { ...s[2]!, alive: false }, s.map((x) => (x.id === 11 ? { ...x, alive: false } : x)), fixed(0))).toBeNull();
  });

  it('hands on the role the dead seat played, even if promoted (bug 8), with its room', () => {
    const s = seats(t, Object.assign(dead(1), { 12: { promotedId: 1 } }), [...ALL.slice(0, 12), 16]);
    const p = promotionFor(t, { ...s[1]!, alive: false }, s, fixed(0));
    expect(p).toBeNull(); // the wolf cub (seat 13) already plays a werewolf
    const s2 = seats(t, [], [...ALL.slice(0, 12), 16]);
    const promoted = { ...s2[10]!, promotedId: 1, alive: false }; // seat 11 was promoted to werewolf
    expect(promotionFor(t, promoted, s2, fixed(0))).toMatchObject({ seatId: 13, promotedId: 1, room: { group: 'Wolves', text: 'P13 has been promoted and can join this chat room.' } });
  });

  it('a promoted Brutal seat keeps its Brutal Kill', () => {
    const s = seats(t, Object.assign([], { 10: { attributes: ['Brutal'] } }));
    expect(promotionFor(t, { ...s[2]!, alive: false }, s, fixed(0))!.actions).toEqual({ actions: ['View', 'Brutal Kill'], targets: 'alive', group: null });
  });
});

describe('reveals', () => {
  const t = playTemplate();

  it('none unless the template reveals, a passive priest lives, or a White Hat', () => {
    const s = seats(t);
    expect(revealText(t, s[2]!, s)).toBe('');
    expect(revealText({ ...t, roleReveal: true }, s[2]!, s)).toBe('P3 was a Seer\n');
    expect(revealText(t, s[12]!, s)).toBe('P13 was Good\n');
    expect(revealText(t, { ...s[2]!, attributes: ['White Hat'] }, s)).toBe('P3 was a Seer\n');
    const passive = { ...t, priest: 'passive' as const };
    expect(revealText(passive, s[2]!, s)).toBe('P3 was a Seer\n');
    expect(revealText(passive, s[2]!, seats(t, dead(7)))).toBe('');
  });

  it('each kind, by the role played now', () => {
    const r = (revealAs: RuleTemplate['roles'][number]['revealAs']) => ({ ...t, roleReveal: true, roles: t.roles.map((x) => (x.id === 1 ? { ...x, revealAs } : x)) });
    const s = seats(t);
    expect(revealText(r({ kind: 'both' }), s[0]!, s)).toBe('P1 was an Evil Werewolf\n');
    expect(revealText(r({ kind: 'side' }), s[0]!, s)).toBe('P1 was Evil\n');
    expect(revealText(r({ kind: 'text', text: 'a big bad wolf' }), s[0]!, s)).toBe('P1 was a big bad wolf\n');
    expect(revealText(r({ kind: 'none' }), s[0]!, s)).toBe('');
    expect(revealText({ ...t, roleReveal: true }, { ...s[10]!, promotedId: 3 }, s)).toBe('P11 was a Seer\n');
  });
});

describe('the end of the game', () => {
  const t = playTemplate();
  const only = (alive: number[], over: Partial<RuleSeat>[] = []) => seats(t, over).map((s) => ({ ...s, alive: alive.includes(s.id) }));

  it('no wolves: Good; parity: Evil, unless the hunters hold', () => {
    expect(gameEnd(t, only([3, 8, 9]))).toEqual({ winner: 'Good', text: 'Game Over.\nVillage has killed all the wolves.' });
    expect(gameEnd(t, only([1, 3]))).toEqual({ winner: 'Evil', text: 'Game Over.\nWolves have reached parity.' });
    expect(gameEnd(t, only([1, 8]))).toEqual({ winner: 'Good', text: 'Game Over.\nHunter kills the final wolf.' });
    expect(gameEnd(t, only([1, 3, 9]))).toBeNull();
  });

  it('wolves overtaking the rest ends it (bug 4); parity follows promotion', () => {
    expect(gameEnd(t, only([1, 2, 3]))!.winner).toBe('Evil');
    expect(gameEnd(t, only([1, 2, 8]))!.winner).toBe('Evil');
    expect(gameEnd(t, only([11, 3, 8], Object.assign([], { 10: { promotedId: 1 } })))).toBeNull();
    expect(gameEnd(t, only([11, 3], Object.assign([], { 10: { promotedId: 1 } })))!.winner).toBe('Evil');
  });
});

describe('the activity check', () => {
  const { lastDawn, seat } = activityFixture();

  it('flags living seats with no post since the last dawn, from Day 2', () => {
    const list = [
      seat(1, { lastPost: null }),
      seat(2, { lastPost: lastDawn.subtract({ hours: 1 }) }),
      seat(3, { lastPost: lastDawn.add({ hours: 1 }) }),
      seat(4, { lastPost: null, alive: false }),
      seat(5, { lastPost: null, needReplace: true }),
      seat(6, { lastPost: null, heldSince: lastDawn.add({ hours: 2 }) }),
    ];
    expect(inactiveSeats(list, lastDawn, 1)).toEqual([1, 2]);
    expect(inactiveSeats(list, lastDawn, 0)).toEqual([]);
  });
});

describe('the words', () => {
  it('say Cassandra and day kill, never Cassy or lynch', () => {
    const t = playTemplate({ roleReveal: true });
    const texts = [NO_DAY_KILL, NO_NIGHT_DEATH, ORDERS_LOCKED, NO_VIEW_ORDER, VIEW_BLOCKED, NO_PRIEST_VIEW, gameEnd(t, [])!.text];
    for (const text of texts) expect(text).not.toMatch(/cassy|lynch/i);
  });
});
