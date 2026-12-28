// Automod step 8: the state machine (src/automod/engine.ts), on snapshots
// made by hand (no database).
import { describe, expect, it } from 'vitest';
import { sqlTime, step, waitDone, type Change } from '../../../src/automod/engine.ts';
import type { GameSnapshot, SnapSeat } from '../../../src/automod/snapshot.ts';
import { noticeHtml } from '../../../src/automod/texts.ts';
import type { DayTally } from '../../../src/votes/tally.ts';
import { fixed, seeded, starterTemplate } from './rules-helpers.ts';

const TZ = 'America/Chicago';
const at = (s: string) => Temporal.PlainDateTime.from(s).toZonedDateTime(TZ);
// Wednesday noon, Central.
const NOW = at('2027-01-06T12:00').toInstant();

/**
 * A living seat for the engine tests, changed by `over`.
 *
 * @param id - the seat id (user 1000 + id, player P<id>)
 * @param over - fields to change
 * @returns the seat
 */
function seat(id: number, over: Partial<SnapSeat> = {}): SnapSeat {
  return {
    id,
    userId: 1000 + id,
    name: `P${id}`,
    alive: true,
    roleId: null,
    promotedId: null,
    attributes: [],
    toughLives: 0,
    locked: false,
    heldSince: NOW.subtract({ hours: 24 * 3 }),
    needToConfirm: false,
    checkedAt: NOW.subtract({ hours: 1 }),
    needReplace: false,
    modchat: null,
    lastPost: null,
    ...over,
  };
}

/**
 * A game snapshot for the engine tests: the starter template, changed by `over`.
 *
 * @param over - fields to change
 * @returns the snapshot
 */
function snap(over: Partial<GameSnapshot> = {}): GameSnapshot {
  return {
    id: 1,
    title: 'Wolf game',
    threadId: 555,
    status: 'Sign-up',
    phase: 'night',
    day: 0,
    state: 'signup',
    maxPlayers: 9,
    speed: 'Standard',
    dayKillAt: 17 * 3600 + 60,
    nightAt: 9 * 3600 + 60,
    dayLength: 0,
    nightLength: 0,
    weekends: false,
    madeAt: NOW.subtract({ hours: 48 }),
    deadline: null,
    startAt: null,
    tieBreak: 'lhlv',
    votesScannedTo: null,
    collectedAt: null,
    wait: null,
    template: starterTemplate(),
    seats: Array.from({ length: 9 }, (_, i) => seat(i + 1)),
    orders: [],
    rooms: [],
    ...over,
  };
}

/**
 * Seats 1-9 dealt roles 1-9 of the starter template (seat 1 and 2 wolves, 3 seer, …, 9 Tough villager).
 *
 * @param over - fields to change, per seat
 * @returns the seats
 */
const playing = (over: Partial<SnapSeat>[] = []) =>
  Array.from({ length: 9 }, (_, i) => seat(i + 1, { roleId: i + 1, attributes: i === 8 ? ['Tough'] : [], toughLives: i === 8 ? 1 : 0, ...over[i] }));
const kinds = (changes: Change[]) => changes.map((c) => c.kind);
const find = (changes: Change[], kind: string) => changes.filter((c) => c.kind === kind);

describe('sign-up', () => {
  it('a full game starts: seats, rooms, notices, the GeekMail and the Night 0 post', () => {
    const s = step({ snap: snap(), now: NOW, random: seeded(3), tally: null })!;
    expect(s.name).toBe('start');
    expect(find(s.changes, 'seat_setup')).toHaveLength(9);
    expect(find(s.changes, 'seat_setup')[0]).toMatchObject({ kind: 'seat_setup', role: expect.any(Number), side: expect.stringMatching(/Good|Evil/) });
    expect(find(s.changes, 'mod_room')).toHaveLength(9);
    expect(find(s.changes, 'room').map((c) => c.name)).toEqual(['Wolves', 'Dead Chat']);
    expect(find(s.changes, 'place')).toHaveLength(2);
    expect(find(s.changes, 'outbox')).toEqual([{ kind: 'outbox', name: 'vote_counter_rules' }]);
    expect(find(s.changes, 'mail_players')[0]!.text).toContain('https://cassandrawerewolf.com/game/555');
    expect(find(s.changes, 'post')).toEqual([{ kind: 'post', text: expect.stringMatching(/^It is Night 0\..*Thu\. Jan 7, 2027 at 9:01 AM$/), wait: 0 }]);
    expect(find(s.changes, 'deadline')).toEqual([{ kind: 'deadline', at: '2027-01-07 09:01:00' }]);
    expect(find(s.changes, 'state')).toEqual([{ kind: 'state', name: 'night0' }]);
    // The sorcerer learns who the wolves are.
    expect(find(s.changes, 'notice').some((c) => String(c.text).includes(' is a Werewolf.'))).toBe(true);
  });

  it('random N0 views open at Day 1, waiting for the Dawn post', () => {
    const s = step({ snap: snap({ template: starterTemplate({ randomN0: true }) }), now: NOW, random: seeded(3), tally: null })!;
    expect(find(s.changes, 'post')).toEqual([{ kind: 'post', text: '[b][Dawn][/b]\nDusk will be at Thu. Jan 7, 2027 at 5:01 PM.\n', wait: 1 }]); // 5 hours is under a day's minimum
    expect(find(s.changes, 'state')).toEqual([{ kind: 'state', name: 'dawn_wait' }]);
  });

  it('asks and removes before it starts; an empty old game is canceled', () => {
    const seats = Array.from({ length: 9 }, (_, i) => seat(i + 1));
    seats[0] = seat(1, { needToConfirm: true, checkedAt: NOW.subtract({ hours: 25 }) });
    seats[1] = seat(2, { checkedAt: NOW.subtract({ hours: 24 * 8 }) });
    const s = step({ snap: snap({ seats }), now: NOW, random: seeded(1), tally: null })!;
    expect(s.name).toBe('signup');
    expect(kinds(s.changes)).toEqual(['seat_remove', 'ask_confirm', 'log', 'log']);
    expect(find(s.changes, 'ask_confirm')[0]).toMatchObject({ seat: 2, subject: 'Please confirm your interest in playing Wolf game' });
    const empty = step({ snap: snap({ seats: [], madeAt: NOW.subtract({ hours: 24 * 8 }) }), now: NOW, random: seeded(1), tally: null })!;
    expect(kinds(empty.changes)).toEqual(['cancel', 'state', 'log']);
    expect(step({ snap: snap({ seats: [] }), now: NOW, random: seeded(1), tally: null })).toBeNull();
  });

  it('a game that skips weekends doesn’t start on a Saturday', () => {
    const saturday = at('2027-01-09T12:00').toInstant();
    expect(step({ snap: snap(), now: saturday, random: seeded(3), tally: null })).toBeNull();
    expect(step({ snap: snap({ weekends: true }), now: saturday, random: seeded(3), tally: null })!.name).toBe('start');
  });
});

describe('dawn', () => {
  const night = (over: Partial<GameSnapshot> = {}) =>
    snap({ state: 'night', status: 'In Progress', day: 1, deadline: at('2027-01-06T09:01'), seats: playing(), ...over });

  it('waits for the deadline, or for every living seat to lock', () => {
    expect(step({ snap: night({ deadline: at('2027-01-06T13:00') }), now: NOW, random: fixed(0), tally: null })).toBeNull();
    const locked = playing(Array.from({ length: 9 }, () => ({ locked: true })));
    expect(step({ snap: night({ deadline: at('2027-01-06T13:00'), seats: locked }), now: NOW, random: fixed(0), tally: null })!.name).toBe('dawn');
  });

  it('the kill, the views, the rooms and the Dawn post, timed from the deadline', () => {
    const orders = [
      { seatId: 1, action: 'Kill', targetSeat: 3, day: 1, at: 1 },
      { seatId: 3, action: 'View', targetSeat: 2, day: 1, at: 2 },
    ];
    const seats = playing(Array.from({ length: 9 }, (_, i) => ({ lastPost: i === 4 ? null : NOW.subtract({ hours: 1 }) })));
    const s = step({ snap: night({ orders, seats }), now: NOW, random: fixed(0), tally: null })!;
    // The seer viewed before dying; the view is still told.
    expect(find(s.changes, 'notice')).toContainEqual({ kind: 'notice', room: 'mod:3', text: noticeHtml('P2 is a Werewolf.') });
    expect(find(s.changes, 'place')).toEqual([{ kind: 'place', room: 'name:Dead Chat', seat: 3 }]);
    expect(find(s.changes, 'post')).toEqual([{ kind: 'post', text: '[b][Dawn][/b]\nDusk will be at Wed. Jan 6, 2027 at 5:01 PM.\n[b][Killed P3][/b]\n', wait: 1 }]);
    expect(find(s.changes, 'need_replace')).toEqual([{ kind: 'need_replace', seat: 5 }]);
    expect(find(s.changes, 'state')).toEqual([{ kind: 'state', name: 'dawn_wait' }]);
  });

  it('a dead wolf leaves the wolves’ room locked; a promotion joins its room', () => {
    const t = starterTemplate({ roles: starterTemplate().roles.map((r) => (r.id === 6 ? { ...r, promoteOnDeathOf: ['werewolf' as const] } : r)) });
    const s = step({ snap: night({ template: t, orders: [{ seatId: 2, action: 'Kill', targetSeat: 1, day: 1, at: 1 }] }), now: NOW, random: fixed(0), tally: null })!;
    expect(find(s.changes, 'place_lock')).toEqual([{ kind: 'place_lock', room: 'name:Wolves', seat: 1 }]);
    expect(find(s.changes, 'seat_promote')).toEqual([{ kind: 'seat_promote', seat: 6, amRole: 1, targets: 'alive', actions: 'Kill', group: 'Wolves' }]);
    expect(find(s.changes, 'place')).toContainEqual({ kind: 'place', room: 'name:Wolves', seat: 6 });
  });
});

describe('waits, dusk and the day kill', () => {
  const sent = NOW.subtract({ minutes: 2 });
  const waiting = (over: Partial<GameSnapshot> = {}) =>
    snap({ state: 'dawn_wait', status: 'In Progress', day: 2, phase: 'day', seats: playing(), wait: { id: 7, sentAt: sent, postId: 900, failed: false }, ...over });

  it('waits until the scanner has read the post; asks the collector once', () => {
    expect(waitDone(waiting({ votesScannedTo: 899 }))).toBe(false);
    expect(step({ snap: waiting({ votesScannedTo: 899, collectedAt: NOW.subtract({ minutes: 4 }) }), now: NOW, random: fixed(0), tally: null })).toEqual({
      name: 'collect',
      changes: [{ kind: 'collect_now' }],
    });
    expect(step({ snap: waiting({ votesScannedTo: 899, collectedAt: null }), now: NOW, random: fixed(0), tally: null })).toBeNull();
    expect(step({ snap: waiting({ votesScannedTo: 899, wait: { id: 7, sentAt: null, postId: null, failed: true } }), now: NOW, random: fixed(0), tally: null })).toBeNull();
  });

  it('read: the game goes on, or ends', () => {
    expect(step({ snap: waiting({ votesScannedTo: 900 }), now: NOW, random: fixed(0), tally: null })).toEqual({
      name: 'day',
      changes: [{ kind: 'wait_clear' }, { kind: 'state', name: 'day' }],
    });
    const wolvesDead = playing([{ alive: false }, { alive: false }]);
    const end = step({ snap: waiting({ votesScannedTo: 900, seats: wolvesDead }), now: NOW, random: fixed(0), tally: null })!;
    expect(end.name).toBe('finish');
    expect(find(end.changes, 'finish')).toEqual([{ kind: 'finish', name: 'Good' }]);
    expect(find(end.changes, 'post')[0]!.text).toBe('Game Over.\nVillage has killed all the wolves.');
  });

  it('dusk at the deadline, or early on nightfall votes', () => {
    const day = (deadline: string) => snap({ state: 'day', status: 'In Progress', day: 2, phase: 'day', seats: playing(), deadline: at(deadline) });
    const s = step({ snap: day('2027-01-06T11:59'), now: NOW, random: fixed(0), tally: null })!;
    expect(find(s.changes, 'post')[0]!.text).toMatch(/^\[b\]\[Dusk\]\[\/b\]\nDawn will be at Thu\. Jan 7, 2027 at 9:01 AM\./);
    expect(find(s.changes, 'state')).toEqual([{ kind: 'state', name: 'dusk_wait' }]);
    const allNightfall: DayTally = {
      day: 2,
      byVotee: [{ id: 1001, isPlayer: true, name: 'P1', count: 1, votes: [{ id: 1002, isPlayer: true, name: 'P2', voteNumber: 1, unvoted: false, nightfall: true }] }],
      byVoter: [],
      notVoting: [],
    };
    expect(step({ snap: day('2027-01-06T17:01'), now: NOW, random: fixed(0), tally: allNightfall })!.name).toBe('dusk');
    expect(step({ snap: day('2027-01-06T17:01'), now: NOW, random: fixed(0), tally: null })).toBeNull();
  });

  it('a Standard deadline minute counts: dusk at 12:00 comes at 12:01; a Fast deadline is exact', () => {
    const day = (speed: 'Standard' | 'Fast') =>
      snap({ state: 'day', status: 'In Progress', day: 2, phase: 'day', seats: playing(), speed, deadline: at('2027-01-06T12:00') });
    const when = (s: string) => Temporal.Instant.from(`${s}-06:00`);
    expect(step({ snap: day('Standard'), now: when('2027-01-06T12:00:00'), random: fixed(0), tally: null })).toBeNull();
    expect(step({ snap: day('Standard'), now: when('2027-01-06T12:00:59'), random: fixed(0), tally: null })).toBeNull();
    expect(step({ snap: day('Standard'), now: when('2027-01-06T12:01:00'), random: fixed(0), tally: null })!.name).toBe('dusk');
    expect(step({ snap: day('Fast'), now: when('2027-01-06T12:00:00'), random: fixed(0), tally: null })!.name).toBe('dusk');
  });

  it('the day kill after the Dusk post is read', () => {
    const tally: DayTally = {
      day: 2,
      byVotee: [{ id: 1004, isPlayer: true, name: 'P4', count: 2, votes: [1, 2].map((v) => ({ id: 1000 + v, isPlayer: true, name: `P${v}`, voteNumber: v, unvoted: false, nightfall: false })) }],
      byVoter: [],
      notVoting: [],
    };
    const s = step({ snap: waiting({ state: 'dusk_wait', votesScannedTo: 900, template: starterTemplate({ roleReveal: true }) }), now: NOW, random: fixed(0), tally })!;
    expect(s.name).toBe('daykill');
    expect(find(s.changes, 'post')).toEqual([{ kind: 'post', text: '[b][Killed P4][/b]\nP4 was a Sorcerer\n', wait: 1 }]);
    expect(find(s.changes, 'state')).toEqual([{ kind: 'state', name: 'daykill_wait' }]);
  });
});

describe('the small pieces', () => {
  it('stored times and safe notices', () => {
    expect(sqlTime(at('2027-01-06T09:01:30.5'))).toBe('2027-01-06 09:01:30');
    expect(noticeHtml('<b>Ann & "Bo"</b>\nnext')).toBe('&lt;b&gt;Ann &amp; &quot;Bo&quot;&lt;/b&gt;<br>next');
  });
});
