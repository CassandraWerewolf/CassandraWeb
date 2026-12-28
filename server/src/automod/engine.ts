// Automod's state machine (docs/rebuild/automod-plan.md, section 2): from a
// game's snapshot, the one step it takes now, as a list of changes for
// am_step_apply. Pure: the clock, the random numbers and the day's tally
// are passed in.
//
//   signup        sign-up checks; full and due: the start → night0 (or dawn_wait)
//   night0, night the dawn deadline, or every living seat locked: views,
//                 the night kill, the Dawn post → dawn_wait
//   dawn_wait     the scanner has read the Dawn post: the game ends, or → day
//   day           the dusk deadline, or early dusk: the Dusk post → dusk_wait
//   dusk_wait     the scanner has read the Dusk post: the day kill and its
//                 post → daykill_wait
//   daykill_wait  the scanner has read it: the game ends, or → night
//
// A game that doesn't run over weekends takes no sign-up step and no early
// dawn or dusk on a Saturday or Sunday (US Central), as the old script
// skipped those games then; its deadlines never fall on a weekend, and the
// waits go on.

import { catalogRole, DEAD_CHAT_NAME } from 'cassy-shared/automod';
import { GAME_TZ } from '../games/deadlines.ts';
import { SITE } from '../jobs/bggTexts.ts';
import type { DayTally } from '../votes/tally.ts';
import { inactiveSeats } from './rules/activity.ts';
import { startGame } from './rules/assign.ts';
import { dayKill } from './rules/daykill.ts';
import type { DeathsOutcome } from './rules/deaths.ts';
import { seatRole, type Random } from './rules/model.ts';
import { nightKill } from './rules/night.ts';
import { dawnText, deadlinePassed, duskText, earlyDawn, earlyDusk, isWeekend, night0Text, phaseEnd, phaseStart, type ScheduleGame } from './rules/schedule.ts';
import { confirmMail, NO_PLAYERS_TEXT, signupStep } from './rules/signup.ts';
import { dawnViews } from './rules/views.ts';
import { gameEnd } from './rules/win.ts';
import type { GameSnapshot } from './snapshot.ts';
import { noticeHtml, startMail } from './texts.ts';

/** A change for am_step_apply (its kinds are listed in the procedure). */
export type Change = { kind: string } & Record<string, string | number | null>;

/** One step a game takes: its name and the changes am_step_apply saves, in order. */
export interface Step {
  /** What the step was (start, dawn, dusk, daykill, …), for the log. */
  name: string;
  /** The changes, saved in this order in one transaction. */
  changes: Change[];
}

/** What {@link step} decides from: the game, the time, the random numbers and the day's tally. */
export interface StepInput {
  /** The game as am_game_snapshot read it. */
  snap: GameSnapshot;
  /** The time of this jobs round. */
  now: Temporal.Instant;
  /** Random numbers in [0, 1) (role deals, random targets). */
  random: Random;
  /** The tally of the game's day (for early dusk and the day kill); null: none. */
  tally: DayTally | null;
}

/**
 * A stored datetime: Central clock time, to the second.
 *
 * @param t - the time, in any time zone
 * @returns 'YYYY-MM-DD HH:MM:SS' in US Central time
 */
export const sqlTime = (t: Temporal.ZonedDateTime): string =>
  t.withTimeZone(GAME_TZ).toPlainDateTime().round({ smallestUnit: 'second', roundingMode: 'floor' }).toString().replace('T', ' ');

const modRoom = (seatId: number): string => `mod:${seatId}`;
const namedRoom = (name: string): string => `name:${name}`;
const notice = (room: string, text: string): Change => ({ kind: 'notice', room, text: noticeHtml(text) });
const log = (step: string, text: string): Change => ({ kind: 'log', step, text });

/**
 * The schedule rules' view of the game.
 *
 * @param snap - the game
 * @returns its speed, deadline times, phase lengths and weekend setting
 */
function schedule(snap: GameSnapshot): ScheduleGame {
  return {
    speed: snap.speed,
    dayKillAt: snap.dayKillAt,
    nightAt: snap.nightAt,
    dayLength: snap.dayLength,
    nightLength: snap.nightLength,
    weekends: snap.weekends,
  };
}

/**
 * Whether the post the game waits for is out and the vote scanner has read it.
 *
 * @param snap - the game
 * @returns true when there is no wait, or the post is sent and scanned
 */
export function waitDone(snap: GameSnapshot): boolean {
  const w = snap.wait;
  if (!w) return true;
  return w.sentAt !== null && w.postId !== null && snap.votesScannedTo !== null && snap.votesScannedTo >= w.postId;
}

/**
 * The step for the game now. Pure: everything it needs is passed in.
 *
 * @param input - the game, the time, the random numbers and the day's tally
 * @returns the step to save, or null: nothing to do this round
 * @example
 * const next = step({ snap, now: Temporal.Now.instant(), random: Math.random, tally });
 * if (next) await callProc('jobs', 'am_step_apply', [snap.id, snap.state, snap.day, snap.wait?.id ?? null, JSON.stringify(next.changes)]);
 */
export function step({ snap, now, random, tally }: StepInput): Step | null {
  const zoned = now.toZonedDateTimeISO(GAME_TZ);
  const quietWeekend = !snap.weekends && isWeekend(zoned);
  const due = snap.deadline !== null && deadlinePassed(snap.speed, snap.deadline, now);

  switch (snap.state) {
    case 'signup':
      return quietWeekend ? null : signup(snap, now, random);
    case 'night0':
    case 'night':
      return due || (!quietWeekend && earlyDawn(snap.seats)) ? dawn(snap, zoned, random) : null;
    case 'day':
      return due || (!quietWeekend && tally !== null && earlyDusk(tally, snap.tieBreak)) ? dusk(snap, zoned) : null;
    case 'dawn_wait':
    case 'dusk_wait':
    case 'daykill_wait': {
      if (snap.wait?.failed) return null;
      if (!waitDone(snap)) return collectSoon(snap);
      if (snap.state === 'dusk_wait') return dayKillStep(snap, random, tally);
      return afterResults(snap, snap.state === 'dawn_wait' ? 'day' : 'night');
    }
    case 'finished':
      return null;
  }
}

/**
 * The post is out but not read yet: have the collector read the thread in its next round (once).
 *
 * @param snap - a game waiting for a post
 * @returns a collect step, or null when the collector has read the thread since the post went out
 */
function collectSoon(snap: GameSnapshot): Step | null {
  const sent = snap.wait?.sentAt ?? null;
  if (sent === null || snap.collectedAt === null || Temporal.Instant.compare(snap.collectedAt, sent) >= 0) return null;
  return { name: 'collect', changes: [{ kind: 'collect_now' }] };
}

/**
 * A game in sign-up: take off the unconfirmed, ask the week-old to confirm,
 * cancel an empty old game; with none of those, start it when full and due.
 *
 * @param snap - the game in sign-up
 * @param now - the time of this round
 * @param random - random numbers for the start's deal
 * @returns the sign-up or start step, or null: nothing to do
 */
function signup(snap: GameSnapshot, now: Temporal.Instant, random: Random): Step | null {
  const seats = snap.seats.map((s) => ({ id: s.id, checkedAt: s.checkedAt ?? s.heldSince ?? now, asked: s.needToConfirm }));
  const out = signupStep(
    { maxPlayers: snap.maxPlayers, speed: snap.speed, startAt: snap.startAt, createdAt: snap.madeAt ?? now },
    seats,
    now,
  );
  const changes: Change[] = [];
  for (const id of out.remove) changes.push({ kind: 'seat_remove', seat: id });
  const mail = confirmMail(snap.title, snap.threadId ?? 0);
  for (const id of out.ask) changes.push({ kind: 'ask_confirm', seat: id, subject: mail.subject, text: mail.body });
  if (out.remove.length > 0) changes.push(log('signup', `Took ${out.remove.length} unconfirmed player(s) off the list.`));
  if (out.ask.length > 0) changes.push(log('signup', `Asked ${out.ask.length} player(s) to confirm.`));
  if (out.cancel) {
    changes.push({ kind: 'cancel' }, { kind: 'state', name: 'finished' }, log('signup', NO_PLAYERS_TEXT.trim()));
  }
  if (changes.length > 0) return { name: 'signup', changes };
  return out.start ? start(snap, now.toZonedDateTimeISO(GAME_TZ), random) : null;
}

/**
 * The start: deal the roles, make the moderator chats, group rooms and Dead
 * Chat, send the Night 0 notices and the start GeekMail, and post the Night 0
 * or Day 1 opening (the game then waits for that post).
 *
 * @param snap - the full game in sign-up
 * @param now - the time of this round, Central
 * @param random - random numbers for the deal and random Night 0 views
 * @returns the start step
 */
function start(snap: GameSnapshot, now: Temporal.ZonedDateTime, random: Random): Step {
  const t = snap.template;
  const seats = [...snap.seats].sort((a, b) => a.id - b.id);
  const out = startGame(t, seats.map((s) => ({ id: s.id, userId: s.userId, name: s.name })), random);
  const changes: Change[] = [];
  for (const d of out.dealt) {
    const role = t.roles.find((r) => r.id === d.roleId)!;
    changes.push({
      kind: 'seat_setup',
      seat: d.seatId,
      amRole: d.roleId,
      role: catalogRole(role.role).roleId,
      side: role.side,
      targets: d.actions.targets,
      actions: d.actions.actions.join(', '),
      group: d.actions.group,
      attributes: d.attributes.join(','),
      comment: d.modComment,
      lives: d.toughLives,
    });
  }
  changes.push({ kind: 'start' }, { kind: 'outbox', name: 'vote_counter_rules' });
  for (const s of seats) changes.push({ kind: 'mod_room', seat: s.id, name: `Mod chat - ${s.name}` });
  for (const g of out.groupRooms) {
    changes.push({ kind: 'room', name: g.group });
    for (const id of g.seatIds) changes.push({ kind: 'place', room: namedRoom(g.group), seat: id });
  }
  changes.push({ kind: 'room', name: DEAD_CHAT_NAME });
  for (const n of out.notices) changes.push(notice(modRoom(n.seatId), n.text));
  const mail = startMail(snap.title, snap.threadId, SITE);
  changes.push({ kind: 'mail_players', subject: mail.subject, text: mail.body });

  const at = schedule(snap);
  if (out.opensAt === 'day1') {
    const dusk = phaseEnd(at, 'day', now);
    changes.push(
      { kind: 'post', text: dawnText(dusk), wait: 1 },
      { kind: 'deadline', at: sqlTime(dusk) },
      { kind: 'made_at' },
      { kind: 'state', name: 'dawn_wait' },
      { kind: 'collect_now' },
    );
  } else {
    const dawn = phaseEnd(at, 'night', now);
    changes.push({ kind: 'post', text: night0Text(dawn), wait: 0 }, { kind: 'deadline', at: sqlTime(dawn) }, { kind: 'state', name: 'night0' });
  }
  changes.push(log('start', `Started with ${seats.length} players; opens at ${out.opensAt === 'day1' ? 'Day 1' : 'Night 0'}.`));
  return { name: 'start', changes };
}

/**
 * The changes a step's deaths make: lives, notices, promotions, orders, locks, rooms.
 *
 * @param snap - the game before the deaths
 * @param out - what the night kill or day kill rules decided
 * @returns the changes, in the order they are saved
 */
function deathChanges(snap: GameSnapshot, out: DeathsOutcome): Change[] {
  const changes: Change[] = [];
  for (const [seat, lives] of out.toughLives) changes.push({ kind: 'tough', seat, lives });
  for (const seat of out.locks) changes.push({ kind: 'lock', seat });
  for (const id of out.killed) {
    const seat = snap.seats.find((s) => s.id === id)!;
    const group = seatRole(seat, snap.template)?.role.group ?? null;
    if (group !== null) changes.push({ kind: 'place_lock', room: namedRoom(group), seat: id });
    changes.push({ kind: 'place', room: namedRoom(DEAD_CHAT_NAME), seat: id });
  }
  for (const p of out.promotions) {
    changes.push({
      kind: 'seat_promote',
      seat: p.seatId,
      amRole: p.promotedId,
      targets: p.actions.targets,
      actions: p.actions.actions.join(', '),
      group: p.actions.group,
    });
    if (p.room) {
      changes.push({ kind: 'place', room: namedRoom(p.room.group), seat: p.seatId }, notice(namedRoom(p.room.group), p.room.text));
    }
  }
  for (const n of out.notices) changes.push(notice(modRoom(n.seatId), n.text));
  for (const o of out.orders) changes.push({ kind: 'order', seat: o.seatId, name: o.action, target: o.targetSeat, day: o.day });
  return changes;
}

const names = (snap: GameSnapshot, ids: number[]): string =>
  ids.length === 0 ? 'no one' : ids.map((id) => snap.seats.find((s) => s.id === id)?.name ?? `seat ${id}`).join(', ');

/**
 * Dawn: ask for replacements for silent players (from Day 1), send the
 * night's views, apply the night kill, post the Dawn post with the next dusk
 * deadline, and wait for it.
 *
 * @param snap - the game at night
 * @param now - the time of this round, Central
 * @param random - random numbers for the night's random choices
 * @returns the dawn step
 */
function dawn(snap: GameSnapshot, now: Temporal.ZonedDateTime, random: Random): Step {
  const changes: Change[] = [];
  if (snap.day >= 1) {
    const lastDawn = snap.madeAt ?? now.toInstant();
    const idle = inactiveSeats(
      snap.seats.map((s) => ({ id: s.id, alive: s.alive, needReplace: s.needReplace, heldSince: s.heldSince ?? Temporal.Instant.fromEpochMilliseconds(0), lastPost: s.lastPost })),
      lastDawn,
      snap.day,
    );
    for (const seat of idle) changes.push({ kind: 'need_replace', seat });
    if (idle.length > 0) changes.push(log('dawn', `Asked for replacements for ${names(snap, idle)}: no post since the last dawn.`));
  }
  for (const v of dawnViews(snap.template, snap.seats, snap.orders, snap.day)) changes.push(notice(modRoom(v.seatId), v.text));
  const out = nightKill(snap.template, snap.seats, snap.orders, snap.day, random);
  changes.push(...deathChanges(snap, out));
  const dusk = phaseEnd(schedule(snap), 'day', phaseStart(now, snap.deadline));
  changes.push(
    { kind: 'post', text: dawnText(dusk) + out.post, wait: 1 },
    { kind: 'deadline', at: sqlTime(dusk) },
    { kind: 'phase_at', at: sqlTime(now) },
    { kind: 'made_at' },
    { kind: 'state', name: 'dawn_wait' },
    { kind: 'collect_now' },
    log('dawn', `Dawn after night ${snap.day}: killed ${names(snap, out.killed)}.`),
  );
  return { name: 'dawn', changes };
}

/**
 * Dusk: post the Dusk post with the next dawn deadline, and wait for it.
 *
 * @param snap - the game in the day
 * @param now - the time of this round, Central
 * @returns the dusk step
 */
function dusk(snap: GameSnapshot, now: Temporal.ZonedDateTime): Step {
  const dawnAt = phaseEnd(schedule(snap), 'night', phaseStart(now, snap.deadline));
  return {
    name: 'dusk',
    changes: [
      { kind: 'post', text: duskText(dawnAt), wait: 1 },
      { kind: 'deadline', at: sqlTime(dawnAt) },
      { kind: 'phase_at', at: sqlTime(now) },
      { kind: 'state', name: 'dusk_wait' },
      { kind: 'collect_now' },
      log('dusk', `Dusk on day ${snap.day}.`),
    ],
  };
}

const EMPTY_TALLY = (day: number): DayTally => ({ day, byVotee: [], byVoter: [], notVoting: [] });

/**
 * The day kill, once the Dusk post is read: the tally's leader dies (or no
 * one), and the result post goes out; the game waits for it.
 *
 * @param snap - the game after dusk
 * @param random - random numbers for the day kill's random choices
 * @param tally - the day's final tally, or null (an empty one is used)
 * @returns the day kill step
 */
function dayKillStep(snap: GameSnapshot, random: Random, tally: DayTally | null): Step {
  const out = dayKill(snap.template, snap.seats, snap.orders, snap.day, tally ?? EMPTY_TALLY(snap.day), random);
  return {
    name: 'daykill',
    changes: [
      ...deathChanges(snap, out),
      { kind: 'post', text: out.post, wait: 1 },
      { kind: 'state', name: 'daykill_wait' },
      { kind: 'collect_now' },
      log('daykill', `Day kill on day ${snap.day}: killed ${names(snap, out.killed)}.`),
    ],
  };
}

/**
 * After a Dawn or day-kill post is read: the game ends, or goes on.
 *
 * @param snap - the game, its deaths recorded by the scanner
 * @param next - the state it goes on in
 * @returns the finish step, or the step to the next state
 */
function afterResults(snap: GameSnapshot, next: 'day' | 'night'): Step {
  const end = gameEnd(snap.template, snap.seats);
  if (end) {
    return {
      name: 'finish',
      changes: [
        { kind: 'post', text: end.text, wait: 0 },
        { kind: 'finish', name: end.winner },
        { kind: 'wait_clear' },
        { kind: 'state', name: 'finished' },
        log('finish', `${end.winner} wins.`),
      ],
    };
  }
  return { name: next, changes: [{ kind: 'wait_clear' }, { kind: 'state', name: next }] };
}
