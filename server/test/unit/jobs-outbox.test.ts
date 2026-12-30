// The BGG outbox without a database or BGG: each kind's text (the old site's
// words with Todd's fixes), an outbox round's flow (callProc stubbed, a fake
// writer), the tally poster and the password request's steps.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { name: string; params: unknown[] }[] = [];
let answers: Record<string, (params: unknown[]) => unknown[]> = {};
vi.mock('../../src/db/callProc.ts', () => ({
  callProc: async (_account: string, name: string, params: unknown[] = []) => {
    calls.push({ name, params });
    const answer = answers[name];
    if (!answer) throw new Error(`no stub for ${name}`);
    return answer(params);
  },
}));
vi.mock('../../src/auth/passwords.ts', () => ({ hashPassword: async (p: string) => `hash(${p.length})` }));

const { readFileSync } = await import('node:fs');
const { bggWriteFor, CANCELED_TEXT, passwordMail, playerListMail, playerListText, voteRulesText } = await import('../../src/jobs/bggTexts.ts');
const { claimedAction, outboxSender, randomPassword, RETRY_MINUTES } = await import('../../src/jobs/outbox.ts');
const { tallyPoster } = await import('../../src/jobs/tallyPost.ts');
const { requestPassword } = await import('../../src/auth/passwordRequest.ts');
type ClaimedAction = import('../../src/jobs/bggTexts.ts').ClaimedAction;
type WriteResult = import('../../src/bgg/write.ts').WriteResult;
type BggWriter = import('../../src/bgg/write.ts').BggWriter;

const base: ClaimedAction = {
  id: 1, kind: 'player_list', game_id: 10, seat_id: null, user_id: null, attempts: 1, title: 'Jc Game', status: 'Sign-up', thread_id: 555,
  player_list_id: null, auto_vt: 'No', allow_nightfall: 'Yes', allow_nolynch: 'No', user_name: 'Jc New', replaced_name: 'Jc Old', seat_alias: null,
  moderators: ['Jc Mod A', 'Jc Mod B'], players: ['Jc P1', 'Jc P2'], first_article: 700, list_post_unknown: false,
  subject: null, body: null,
};
const a = (over: Partial<ClaimedAction>): ClaimedAction => ({ ...base, ...over });

describe('what each outbox row says', () => {
  it('the player list: a first post, then edits; only in Sign-up', () => {
    const text = 'Player List According to Cassandra:\nJc P1\nJc P2\n\n2 players are signed up.\n\n To sign up for this game go to \nhttps://cassandrawerewolf.com/game/555\n';
    expect(playerListText(555, ['Jc P1', 'Jc P2'])).toBe(text);
    expect(bggWriteFor(a({}))).toEqual({ type: 'reply', threadId: 555, body: text });
    expect(bggWriteFor(a({ player_list_id: 9001 }))).toEqual({ type: 'edit', articleId: 9001, threadId: 555, body: text });
    expect(bggWriteFor(a({ status: 'Canceled' }))).toEqual({ type: 'skip', reason: "the game isn't in Sign-up (Canceled)" });
    expect(bggWriteFor(a({ thread_id: null }))).toEqual({ type: 'skip', reason: 'the game has no thread' });
    expect(bggWriteFor(a({ list_post_unknown: true }))).toMatchObject({ type: 'hold', minutes: 60 });
    expect(bggWriteFor(a({ list_post_unknown: true, player_list_id: 9001 }))).toMatchObject({ type: 'edit' });
  });

  it('a canceled game edits the player-list post, if there is one', () => {
    expect(bggWriteFor(a({ kind: 'game_canceled', status: 'Canceled', player_list_id: 9001 }))).toEqual({
      type: 'edit', articleId: 9001, threadId: 555, body: 'This game has been canceled. Sign-ups are closed.\n',
    });
    expect(CANCELED_TEXT).toBe('This game has been canceled. Sign-ups are closed.\n');
    expect(bggWriteFor(a({ kind: 'game_canceled' }))).toEqual({ type: 'skip', reason: 'the game has no player-list post' });
  });

  it("the vote counter's rules: the old file word for word, then the game's choices and links", () => {
    const old = readFileSync(new URL('../fixtures/old-cassy_vote_tally.txt', import.meta.url), 'utf8');
    const text = voteRulesText(555, 'lhv', 'No', 'Yes');
    expect(text).toBe(
      old +
        '\nYour Moderator has chosen to use the Longest Held Vote method for a tiebreaker - This is just for Cassandra system, and there may be a different tiebreaker specified by your Moderator in the ruleset.\n' +
        'Your Moderator has chosen to [b]disallow[/b] Nightfall votes.\nYour Moderator has chosen to [b]allow[/b] No Kill votes.\n\n' +
        'Vote Log Page: https://cassandrawerewolf.com/game/555/votes\nVote Tally Page: https://cassandrawerewolf.com/game/555/tally\n',
    );
    expect(voteRulesText(555, 'lhlv', 'Yes', 'No')).toContain('Longest Held Last Vote');
    expect(bggWriteFor(a({ kind: 'vote_counter_rules', auto_vt: 'lhlv' }))).toMatchObject({ type: 'reply', threadId: 555 });
    expect(bggWriteFor(a({ kind: 'vote_counter_rules', auto_vt: 'No' }))).toEqual({ type: 'skip', reason: 'the vote counter is off again' });
  });

  it('replacement replies in the thread', () => {
    expect(bggWriteFor(a({ kind: 'thread_replacement_wanted', user_name: 'Jc Old' }))).toEqual({
      type: 'reply', threadId: 555,
      body: 'r{ We are looking for a player to replace Jc Old.  Please go to https://cassandrawerewolf.com/game/555 to replace the player. }r',
    });
    expect(bggWriteFor(a({ kind: 'thread_replacement_withdrawn', user_name: 'Jc Old' }))).toEqual({
      type: 'reply', threadId: 555, body: 'r{ Jc Old no longer needs to be replaced.}r',
    });
    expect(bggWriteFor(a({ kind: 'thread_player_replaced' }))).toEqual({
      type: 'reply', threadId: 555,
      body:
        'r{ Jc New has replaced Jc Old.  If you have (un)voted Jc Old since the last Cassandra vote tally, please [b][unvote all][/b] ' +
        'and revote your current choice just to make sure Cassandra counts it correctly.}r',
    });
    expect(bggWriteFor(a({ kind: 'thread_player_replaced', replaced_name: null }))).toEqual({ type: 'skip', reason: 'the handover was undone' });
  });

  it('in a game that shows aliases, the replacement texts name the seat by its alias, never the account', () => {
    const alias = (kind: string) => bggWriteFor(a({ kind, seat_alias: 'Fox', user_name: 'Jc New', replaced_name: 'Jc Old' }));
    expect(alias('thread_replacement_wanted')).toMatchObject({ body: expect.stringContaining('looking for a player to replace Fox.') });
    expect(alias('thread_replacement_withdrawn')).toMatchObject({ body: 'r{ Fox no longer needs to be replaced.}r' });
    expect(alias('thread_player_replaced')).toEqual({
      type: 'reply', threadId: 555,
      body:
        'r{ A new player has replaced Fox.  If you have (un)voted Fox since the last Cassandra vote tally, please [b][unvote all][/b] ' +
        'and revote your current choice just to make sure Cassandra counts it correctly.}r',
    });
    expect(alias('mail_replacement_wanted')).toMatchObject({ body: 'Fox has requested to be replaced in Jc Game' });
    expect(alias('mail_replacement_withdrawn')).toMatchObject({ body: 'Fox has withdrawn the request to be replaced in Jc Game' });
    expect(alias('mail_player_replaced')).toMatchObject({ subject: 'Player has been replaced', body: 'A new player has replaced Fox in Jc Game' });
    for (const kind of ['thread_replacement_wanted', 'thread_replacement_withdrawn', 'thread_player_replaced', 'mail_replacement_wanted',
      'mail_replacement_withdrawn', 'mail_player_replaced']) {
      expect(JSON.stringify(alias(kind))).not.toMatch(/Jc New|Jc Old/);
    }
    // An undone hand-over is still skipped.
    expect(bggWriteFor(a({ kind: 'thread_player_replaced', seat_alias: 'Fox', replaced_name: null }))).toEqual({ type: 'skip', reason: 'the handover was undone' });
  });

  it("the moderators' GeekMail, never to Cassandra herself (left out in SQL); skipped with no moderator", () => {
    expect(bggWriteFor(a({ kind: 'mail_player_joined', user_name: 'Jc P2' }))).toEqual({
      type: 'mail', to: ['Jc Mod A', 'Jc Mod B'], subject: 'Player List for Jc Game has been updated',
      body: 'The current player list according to Cassandra is\nJc P1\nJc P2\n\n2 players are signed up.\n\nJc P2 was added.\n\nGo to Game: https://www.boardgamegeek.com/thread/555\n',
    });
    expect(playerListMail('T', null, [], 'X', 'removed').body).toBe('The current player list according to Cassandra is\n\n0 players are signed up.\n\nX was removed.\n');
    expect(bggWriteFor(a({ kind: 'mail_player_left', seat_id: null, user_name: 'Jc P3' }))).toMatchObject({ type: 'mail', body: expect.stringContaining('Jc P3 was removed.') });
    expect(bggWriteFor(a({ kind: 'mail_replacement_wanted', user_name: 'Jc Old' }))).toMatchObject({
      subject: 'Player needs to be replaced', body: 'Jc Old has requested to be replaced in Jc Game',
    });
    expect(bggWriteFor(a({ kind: 'mail_replacement_withdrawn', user_name: 'Jc Old' }))).toMatchObject({
      subject: 'Player no longer needs to be replaced', body: 'Jc Old has withdrawn the request to be replaced in Jc Game',
    });
    expect(bggWriteFor(a({ kind: 'mail_player_replaced' }))).toMatchObject({ subject: 'Player has been replaced', body: 'Jc New has replaced Jc Old in Jc Game' });
    expect(bggWriteFor(a({ kind: 'mail_player_joined', moderators: [] }))).toEqual({ type: 'skip', reason: 'no moderator to write to' });
  });

  it('the password GeekMail, signed Cassandra', () => {
    const m = passwordMail('Jc New', 'abc123def456');
    expect(m.subject).toBe('Cassandra Project Password');
    expect(m.body).toContain('Your username is Jc New \n and your password is = abc123def456\n');
    expect(m.body).toContain('[url=https://cassandrawerewolf.com/password]login and change[/url]');
    expect(m.body.endsWith('Enjoy,\nCassandra\n')).toBe(true);
    expect(m.body).not.toMatch(/Melsana|Pilotbob/);
    expect(randomPassword()).toMatch(/^[A-Za-z0-9_-]{20}$/);
  });

  it('the generated password passes the password rules (step 7.3), for any account name', async () => {
    const { passwordProblem } = await vi.importActual<typeof import('../../src/auth/passwords.ts')>('../../src/auth/passwords.ts');
    for (let i = 0; i < 2000; i++) expect(passwordProblem(randomPassword(), 'Jc New')).toBeNull();
  });

  it('no text says "Cassy" or "lynch"', () => {
    const kinds = ['player_list', 'game_canceled', 'vote_counter_rules', 'thread_replacement_wanted', 'thread_replacement_withdrawn', 'thread_player_replaced',
      'mail_player_joined', 'mail_player_left', 'mail_replacement_wanted', 'mail_replacement_withdrawn', 'mail_player_replaced'];
    const texts = kinds.map((kind) => JSON.stringify(bggWriteFor(a({ kind, auto_vt: 'lhv', player_list_id: 9 }))));
    texts.push(JSON.stringify(passwordMail('X', 'y')));
    for (const t of texts) expect(t).not.toMatch(/cassy|lynch/i);
  });

  it('stored text (migration 40): sent as stored, to the thread, the players or one player; a new thread', () => {
    const body = '[b]Dawn[/b]\nNobody died.';
    expect(bggWriteFor(a({ kind: 'thread_text', body }))).toEqual({ type: 'reply', threadId: 555, body });
    expect(bggWriteFor(a({ kind: 'thread_text', body, thread_id: null }))).toEqual({ type: 'skip', reason: 'the game has no thread' });
    expect(bggWriteFor(a({ kind: 'thread_text' }))).toEqual({ type: 'skip', reason: 'no stored text' });
    expect(bggWriteFor(a({ kind: 'mail_players_text', subject: 'Starting', body }))).toEqual({ type: 'mail', to: ['Jc P1', 'Jc P2'], subject: 'Starting', body });
    expect(bggWriteFor(a({ kind: 'mail_players_text', body }))).toMatchObject({ subject: 'Jc Game' });
    expect(bggWriteFor(a({ kind: 'mail_players_text', body, players: [] }))).toEqual({ type: 'skip', reason: 'no player to write to' });
    expect(bggWriteFor(a({ kind: 'mail_user_text', subject: 'Confirm', body }))).toEqual({ type: 'mail', to: ['Jc New'], subject: 'Confirm', body });
    expect(bggWriteFor(a({ kind: 'mail_user_text', body, user_name: null }))).toEqual({ type: 'skip', reason: 'no player named' });
    // Not about a game (the stale-game job's mails): no game needed, and a copy kept in Cassandra's Sent folder.
    expect(bggWriteFor(a({ kind: 'mail_user_text', game_id: null, title: null, status: null, subject: 'Stale', body }))).toEqual({
      type: 'mail', to: ['Jc New'], subject: 'Stale', body, saveCopy: true,
    });
    expect(bggWriteFor(a({ kind: 'mail_user_text', game_id: null, title: null, status: null, body }))).toMatchObject({ subject: 'Cassandra' });
    expect(bggWriteFor(a({ kind: 'mail_user_text', game_id: null, body: null }))).toEqual({ type: 'skip', reason: 'no stored text' });
    expect(bggWriteFor(a({ kind: 'thread_create', subject: 'Game 1', body, thread_id: null }))).toEqual({ type: 'create', subject: 'Game 1', body });
    expect(bggWriteFor(a({ kind: 'thread_create', subject: 'Game 1', body }))).toEqual({ type: 'skip', reason: 'the game has a thread already' });
    expect(bggWriteFor(a({ kind: 'thread_create', body, thread_id: null }))).toEqual({ type: 'skip', reason: 'no stored subject and text' });
  });

  it('reads bgg_action_claim rows whatever form the JSON arrives in', () => {
    const row = claimedAction({ ...base, moderators: '["M"]', players: null, list_post_unknown: '1', thread_id: '555', seat_alias: 'Fox' });
    expect(row).toMatchObject({ moderators: ['M'], players: [], list_post_unknown: true, thread_id: 555, seat_alias: 'Fox' });
  });
});

/** A writer stand-in: records what it was asked, answers from a list. */
function fakeWriter(results: WriteResult[], opts: { ready?: boolean; mailOk?: boolean; forum?: number } = {}) {
  const asked: unknown[] = [];
  const next = async (what: unknown): Promise<WriteResult> => {
    asked.push(what);
    return results.shift() ?? { kind: 'sent', status: 200, postId: null };
  };
  const w = {
    ready: async () => opts.ready ?? true,
    allowsThread: () => true,
    allowsMail: () => opts.mailOk ?? true,
    reply: (threadId: number, replyTo: number | null, body: string) => next({ reply: threadId, replyTo, body }),
    edit: (articleId: number, threadId: number, body: string) => next({ edit: articleId, threadId, body }),
    geekmail: (to: string[], subject: string, body: string, saveCopy?: boolean) => next({ mail: to, subject, body, ...(saveCopy ? { saveCopy } : {}) }),
    threadForum: opts.forum ?? null,
    createThread: (forum: number, subject: string, body: string) => next({ create: forum, subject, body }),
  };
  return { writer: w as unknown as BggWriter, asked };
}

describe('an outbox round', () => {
  const log: string[] = [];
  let claims: Record<number, Record<string, unknown>>;
  beforeEach(() => {
    calls.length = 0;
    log.length = 0;
    claims = {
      1: { ...base, id: 1, kind: 'player_list' },
      2: { ...base, id: 2, kind: 'game_canceled' },
      3: { ...base, id: 3, kind: 'mail_player_joined', first_article: null },
      4: { ...base, id: 4, kind: 'thread_replacement_wanted', first_article: null, attempts: 6 },
    };
    answers = {
      bgg_actions_due: () => [
        { id: 1, kind: 'player_list', user_name: null },
        { id: 2, kind: 'game_canceled', user_name: null },
        { id: 3, kind: 'mail_player_joined', user_name: 'Jc P2' },
        { id: 4, kind: 'thread_replacement_wanted', user_name: 'Jc Old' },
        { id: 5, kind: 'player_list', user_name: null },
      ],
      bgg_action_claim: (p) => (claims[Number(p[0])] ? [claims[Number(p[0])]!] : []),
      bgg_action_sent: () => [],
      bgg_action_skipped: () => [],
      bgg_action_failed: () => [],
      bgg_action_unknown: () => [],
      bgg_outbox_counts: () => [{ waiting: 3, unknown: 1, gave_up: 0 }],
    };
  });
  const recorded = () => calls.filter((c) => /^bgg_action_(sent|skipped|failed|unknown)$/.test(c.name)).map((c) => [c.name, ...c.params]);

  it("keeps a Sent-folder copy of the stale-game job's GeekMails only (no game), not automod's or the moderators'", async () => {
    const body = 'Your games will be canceled.';
    claims = {
      6: { ...base, id: 6, kind: 'mail_user_text', game_id: null, title: null, status: null, subject: 'Stale', body, user_name: 'Jc Mod A' },
      7: { ...base, id: 7, kind: 'mail_user_text', subject: 'Please confirm', body, user_name: 'Jc P1' },
      3: { ...base, id: 3, kind: 'mail_player_joined', first_article: null },
    };
    answers.bgg_actions_due = () => [
      { id: 6, kind: 'mail_user_text', user_name: 'Jc Mod A' },
      { id: 7, kind: 'mail_user_text', user_name: 'Jc P1' },
      { id: 3, kind: 'mail_player_joined', user_name: 'Jc P2' },
    ];
    const { writer, asked } = fakeWriter([]);
    await outboxSender({ writer, firstArticle: async () => 777, log: (l) => log.push(l) })();
    expect(asked).toEqual([
      { mail: ['Jc Mod A'], subject: 'Stale', body, saveCopy: true },
      { mail: ['Jc P1'], subject: 'Please confirm', body },
      { mail: ['Jc Mod A', 'Jc Mod B'], subject: 'Player List for Jc Game has been updated', body: expect.any(String) },
    ]);
  });

  it('sends each row oldest first and records what happened', async () => {
    const { writer, asked } = fakeWriter([
      { kind: 'sent', status: 200, postId: 9100 },
      { kind: 'unknown', reason: 'BGG answered 502' },
      { kind: 'failed', reason: 'BGG answered 400' },
    ]);
    const firstAsked: number[] = [];
    const round = await outboxSender({ writer, firstArticle: async (t) => (firstAsked.push(t), 777), log: (l) => log.push(l) })();
    expect(round).toEqual({ sent: 1, skipped: 1, failed: 0, gaveUp: 1, unknown: 1, held: 0 });
    expect(asked).toEqual([
      { reply: 555, replyTo: 700, body: playerListText(555, ['Jc P1', 'Jc P2']) },
      { mail: ['Jc Mod A', 'Jc Mod B'], subject: 'Player List for Jc Game has been updated', body: expect.any(String) },
      { reply: 555, replyTo: 777, body: expect.stringContaining('We are looking for a player to replace') },
    ]);
    expect(firstAsked).toEqual([555]);
    expect(recorded()).toEqual([
      ['bgg_action_sent', 1, 9100],
      ['bgg_action_skipped', 2, 'the game has no player-list post'],
      ['bgg_action_unknown', 3, 'BGG answered 502'],
      // The 6th failure gives up.
      ['bgg_action_failed', 4, 'BGG answered 400', null],
    ]);
    expect(log).toContain('[bgg] action 4 (thread_replacement_wanted): gave up after 6 tries: BGG answered 400');
    expect(log.at(-1)).toBe('[bgg] outbox round: 1 sent, 1 skipped, 0 to try again, 1 given up, 1 with an unknown result, 0 held');
    // Ids and reasons only: no names, no text.
    expect(log.join('\n')).not.toMatch(/Jc |Player List|replace Jc/);
  });

  it('a failure waits 1, 5, 15, 60, then 240 minutes; a row not allowed here waits an hour, never given up', async () => {
    expect([...RETRY_MINUTES]).toEqual([1, 5, 15, 60, 240]);
    answers.bgg_actions_due = () => [{ id: 1, kind: 'player_list', user_name: null }, { id: 2, kind: 'game_canceled', user_name: null }];
    claims[1]!.attempts = 3;
    claims[2] = { ...base, id: 2, kind: 'game_canceled', player_list_id: 9001, attempts: 9 };
    const { writer } = fakeWriter([
      { kind: 'failed', reason: 'BGG answered 429' },
      { kind: 'failed', reason: "thread 555 isn't allowed here (CASSY_BGG_WRITE_THREADS)", notAllowed: true },
    ]);
    await outboxSender({ writer, firstArticle: async () => null, log: (l) => log.push(l) })();
    expect(recorded()).toEqual([
      ['bgg_action_failed', 1, 'BGG answered 429', 15],
      ['bgg_action_failed', 2, "thread 555 isn't allowed here (CASSY_BGG_WRITE_THREADS)", 60],
    ]);
  });

  it('a new thread: held while creating threads is off; made and recorded when on; an answer without the thread is unknown', async () => {
    answers.bgg_actions_due = () => [{ id: 9, kind: 'thread_create', user_name: null }];
    answers.bgg_action_thread_made = () => [{ game_id: 10, thread_set: 1 }];
    const row = { ...base, id: 9, kind: 'thread_create', thread_id: null, subject: 'Game 1', body: 'Rules' };
    claims = { 9: { ...row } };
    const off = fakeWriter([]);
    expect(await outboxSender({ writer: off.writer, firstArticle: async () => null, log: (l) => log.push(l) })()).toMatchObject({ held: 1 });
    expect(off.asked).toEqual([]);
    expect(recorded()).toEqual([['bgg_action_failed', 9, 'creating threads is off (CASSY_BGG_CREATE_THREADS)', 60]]);

    calls.length = 0;
    claims = { 9: { ...row } };
    const on = fakeWriter([{ kind: 'sent', status: 200, postId: 900010, threadId: 3300001 }], { forum: 76 });
    expect(await outboxSender({ writer: on.writer, firstArticle: async () => null, log: (l) => log.push(l) })()).toMatchObject({ sent: 1 });
    expect(on.asked).toEqual([{ create: 76, subject: 'Game 1', body: 'Rules' }]);
    expect(calls.find((c) => c.name === 'bgg_action_thread_made')!.params).toEqual([9, 3300001, 900010]);
    expect(recorded()).toEqual([]);

    calls.length = 0;
    claims = { 9: { ...row } };
    const lost = fakeWriter([{ kind: 'sent', status: 200, postId: 900011, threadId: null }], { forum: 76 });
    expect(await outboxSender({ writer: lost.writer, firstArticle: async () => null, log: (l) => log.push(l) })()).toMatchObject({ unknown: 1 });
    expect(recorded()).toEqual([['bgg_action_unknown', 9, "BGG made a thread but its answer didn't say which"]]);
  });

  it('a failed login ends the round after that row', async () => {
    const { writer, asked } = fakeWriter([{ kind: 'failed', reason: 'BGG refused the login (401)', login: true }]);
    await outboxSender({ writer, firstArticle: async () => null, log: (l) => log.push(l) })();
    expect(asked).toHaveLength(1);
    expect(recorded()).toEqual([['bgg_action_failed', 1, 'BGG refused the login (401)', 1]]);
  });

  it('a row someone else took (no claim row) is passed over', async () => {
    claims = {};
    const { writer, asked } = fakeWriter([]);
    expect(await outboxSender({ writer, firstArticle: async () => null, log: (l) => log.push(l) })()).toEqual({
      sent: 0, skipped: 0, failed: 0, gaveUp: 0, unknown: 0, held: 0,
    });
    expect(asked).toHaveLength(0);
  });

  it('a password GeekMail: the password is made, hashed into the claim and mailed; it never reaches the log', async () => {
    answers.bgg_actions_due = () => [{ id: 8, kind: 'password_geekmail', user_name: 'Jc New' }];
    answers.bgg_password_claim = () => [{ id: 8, attempts: 1, user_name: 'Jc New' }];
    const { writer, asked } = fakeWriter([]);
    await outboxSender({ writer, firstArticle: async () => null, log: (l) => log.push(l), newPassword: () => 'pw0123456789' })();
    expect(calls.find((c) => c.name === 'bgg_password_claim')!.params).toEqual([8, 'hash(12)']);
    expect(asked).toEqual([{ mail: ['Jc New'], subject: 'Cassandra Project Password', body: expect.stringContaining('your password is = pw0123456789') }]);
    expect(recorded()).toEqual([['bgg_action_sent', 8, null]]);
    expect(log.join('\n')).not.toContain('pw0123456789');
  });

  it("a password GeekMail to someone not allowed here isn't taken, so the password doesn't change", async () => {
    answers.bgg_actions_due = () => [{ id: 8, kind: 'password_geekmail', user_name: 'Jc New' }];
    const { writer, asked } = fakeWriter([], { mailOk: false });
    expect(await outboxSender({ writer, firstArticle: async () => null, log: (l) => log.push(l) })()).toMatchObject({ held: 1 });
    expect(calls.map((c) => c.name)).toEqual(['bgg_actions_due']);
    expect(asked).toHaveLength(0);
  });

  it('while writing is off (or the login fails) nothing is taken; the log says so once an hour', async () => {
    let clock = 0;
    const off = outboxSender({ writer: null, why: 'writing to BGG is off (CASSY_BGG_WRITE is not on)', firstArticle: async () => null, log: (l) => log.push(l), now: () => clock });
    await off();
    await off();
    clock += 3_600_000;
    await off();
    expect(log).toEqual([
      '[bgg] not sending: writing to BGG is off (CASSY_BGG_WRITE is not on); outbox: 3 waiting, 1 unknown, 0 given up',
      '[bgg] not sending: writing to BGG is off (CASSY_BGG_WRITE is not on); outbox: 3 waiting, 1 unknown, 0 given up',
    ]);
    expect(calls.map((c) => c.name)).toEqual(['bgg_outbox_counts', 'bgg_outbox_counts']);
    log.length = 0;
    const { writer } = fakeWriter([], { ready: false });
    await outboxSender({ writer, firstArticle: async () => null, log: (l) => log.push(l) })();
    expect(log).toEqual(['[bgg] not sending: the BGG login failed (tried again in a while); outbox: 3 waiting, 1 unknown, 0 given up']);
  });
});

describe('the tally poster', () => {
  const log: string[] = [];
  beforeEach(() => {
    calls.length = 0;
    log.length = 0;
    answers = { votes_tally_posted: () => [] };
  });
  const post = (results: WriteResult[], text: string | null = 'TALLY') => {
    const { writer, asked } = fakeWriter(results);
    return { run: tallyPoster(writer, (l) => log.push(l), async () => text)({ gameId: 3, threadId: 555, replyTo: 812 }), asked };
  };

  it('posts the tally in reply to the newest post and clears the flag', async () => {
    const p = post([{ kind: 'sent', status: 200, postId: 9200 }]);
    expect(await p.run).toBe('sent');
    expect(p.asked).toEqual([{ reply: 555, replyTo: 812, body: 'TALLY' }]);
    expect(calls).toEqual([{ name: 'votes_tally_posted', params: [3] }]);
    expect(log).toEqual(['[collect] game 3: tally posted (post 9200)']);
  });

  it('a failure keeps the flag (tried at the next collection); an unknown result clears it (no double post)', async () => {
    expect(await post([{ kind: 'failed', reason: 'BGG answered 429' }]).run).toBe('failed');
    expect(calls).toEqual([]);
    expect(await post([{ kind: 'unknown', reason: 'no answer in time' }]).run).toBe('unknown');
    expect(calls).toEqual([{ name: 'votes_tally_posted', params: [3] }]);
  });

  it('writing off: nothing done, the flag kept', async () => {
    expect(await tallyPoster(null, (l) => log.push(l))({ gameId: 3, threadId: 555, replyTo: 1 })).toBe('off');
    expect(calls).toEqual([]);
  });
});

describe('asking for a password', () => {
  type Check = Awaited<ReturnType<import('../../src/bgg/user.ts').UserChecker>>;
  let bgg: Check;
  let waits: Record<string, number>;
  const checked: string[] = [];
  const checkUser = async (name: string) => (checked.push(name), bgg);
  const input = (name: string, over: Partial<Parameters<typeof requestPassword>[0]> = {}) => ({
    name, ip: '192.0.2.1', account: 'guest' as const, userId: null, skipLimits: false, ...over,
  });
  beforeEach(() => {
    calls.length = 0;
    checked.length = 0;
    bgg = { kind: 'found', name: 'Jc NewName' };
    waits = {};
    answers = {
      auth_attempts_wait: (p) => [{ wait_minutes: waits[String(p[0])] ?? 0 }],
      auth_attempt_record: () => [],
      password_request_name: (p) => (String(p[0]).toLowerCase() === 'jc known' ? [{ id: 5, name: 'Jc Known' }] : []),
      password_request: (p) => [{ id: 6, name: p[0] }],
    };
  });

  it('an account: its name as stored; no BGG check; both limits counted', async () => {
    expect(await requestPassword(input('  jc known '), checkUser)).toEqual({ status: 'queued', name: 'Jc Known' });
    expect(checked).toEqual([]);
    expect(calls.map((c) => [c.name, ...c.params])).toEqual([
      ['auth_attempts_wait', 'signup', null, 0, '192.0.2.1', 5, 60],
      ['auth_attempt_record', 'signup', null, '192.0.2.1'],
      ['password_request_name', 'jc known'],
      ['auth_attempts_wait', 'password_sent', 'Jc Known', 1, null, 0, 60],
      ['password_request', 'Jc Known', null],
      ['auth_attempt_record', 'password_sent', 'Jc Known', '192.0.2.1'],
    ]);
  });

  it("a new name: checked on BGG and stored as BGG spells it; refusals as the old page's", async () => {
    expect(await requestPassword(input('jc newname'), checkUser)).toEqual({ status: 'queued', name: 'Jc NewName' });
    expect(checked).toEqual(['jc newname']);
    bgg = { kind: 'missing' };
    expect(await requestPassword(input('nobody'), checkUser)).toEqual({ status: 'no_bgg_user' });
    bgg = { kind: 'unknown' };
    expect(await requestPassword(input('nobody'), checkUser)).toEqual({ status: 'bgg_error' });
    expect(await requestPassword(input('   '), checkUser)).toEqual({ status: 'bad_name' });
    expect(await requestPassword(input('x'.repeat(51)), checkUser)).toEqual({ status: 'bad_name' });
  });

  it('the limits: 5 an hour from one connection, one GeekMail an hour to one name; staff skip them', async () => {
    waits = { signup: 12 };
    expect(await requestPassword(input('jc known'), checkUser)).toEqual({ status: 'throttled_ip', wait: 12 });
    expect(calls.map((c) => c.name)).toEqual(['auth_attempts_wait']);
    waits = { password_sent: 40 };
    expect(await requestPassword(input('jc known'), checkUser)).toEqual({ status: 'throttled_name', wait: 40, name: 'Jc Known' });
    calls.length = 0;
    expect(await requestPassword(input('jc known', { skipLimits: true, userId: 200, account: 'admin' }), checkUser)).toEqual({ status: 'queued', name: 'Jc Known' });
    expect(calls.map((c) => c.name)).toEqual(['password_request_name', 'password_request', 'auth_attempt_record']);
    expect(calls[1]!.params).toEqual(['Jc Known', 200]);
  });
});
