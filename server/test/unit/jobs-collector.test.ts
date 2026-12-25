// The post collector without a database or BGG: the thread parser, the
// fetcher's request, a round's flow (callProc stubbed) and the service loop.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

const { BGG_USER_AGENT } = await import('../../src/bgg/client.ts');
const { bggThreadFetcher, collectRound, newPosts, postsJson, savingParts } = await import('../../src/jobs/collector.ts');
const { runService } = await import('../../src/jobs/service.ts');
const { centralTime, decodeCharRefs, parseThread } = await import('../../src/jobs/thread.ts');

const article = (id: number, user: string, body: string, edits = 0) =>
  `<article id="${id}" username="${user}" link="https://boardgamegeek.com/thread/1/article/${id}#${id}" postdate="2026-01-05T10:00:00-06:00" editdate="2026-01-05T10:00:00-06:00" numedits="${edits}"><subject>Re: Test</subject><body>${body}</body></article>`;
const thread = (...articles: string[]) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<thread id="1" numarticles="${articles.length}" link="https://boardgamegeek.com/thread/1" termsofuse="https://boardgamegeek.com/xmlapi/termsofuse"><subject>Test</subject><articles>${articles.join('')}</articles></thread>`;

describe('the thread parser', () => {
  it('reads each article: id, name, Central time, edits and the body as HTML', () => {
    const t = parseThread(
      thread(article(10, 'Jc A &amp; B', '&lt;b&gt;[vote x]&lt;/b&gt; caf&#233; &#x1F600; &amp;amp; &quot;q&quot;', 2), article(11, 'Jc C', '')),
    );
    expect(t).toEqual({
      unreadable: 0,
      articles: [
        { articleId: 10, userName: 'Jc A & B', timeStamp: '2026-01-05 10:00:00', numEdits: 2, text: '<b>[vote x]</b> café 😀 &amp; "q"' },
        { articleId: 11, userName: 'Jc C', timeStamp: '2026-01-05 10:00:00', numEdits: 0, text: '' },
      ],
    });
  });

  it('keeps spaces and line breaks, reading CR LF as LF (as ElementTree did)', () => {
    const t = parseThread(thread(article(12, 'Jc A', '  one\r\ntwo\rthree&#13;  ')));
    expect(t?.articles[0]?.text).toBe('  one\ntwo\nthree\r  ');
  });

  it('reads CDATA bodies as they are', () => {
    expect(parseThread(thread(article(13, 'Jc A', '<![CDATA[<b>raw &#233;</b>]]>')))?.articles[0]?.text).toBe('<b>raw &#233;</b>');
  });

  it('reads a thread of one article, and an empty thread', () => {
    expect(parseThread(thread(article(14, 'Jc A', 'x')))?.articles.map((a) => a.articleId)).toEqual([14]);
    expect(parseThread(thread())).toEqual({ articles: [], unreadable: 0 });
  });

  it('skips an article without an id or a date, and counts it', () => {
    const t = parseThread(thread(article(15, 'Jc A', 'x').replace('id="15"', 'id=""'), article(16, 'Jc A', 'y').replace(/postdate="[^"]*"/, 'postdate="soon"'), article(17, 'Jc A', 'z')));
    expect(t?.articles.map((a) => a.articleId)).toEqual([17]);
    expect(t?.unreadable).toBe(2);
  });

  it("is null for something that isn't a thread", () => {
    expect(parseThread('<errors><error><message>Rate limit exceeded.</message></error></errors>')).toBeNull();
    expect(parseThread('<html><body>Cloudflare</body></html>')).toBeNull();
    expect(parseThread('')).toBeNull();
  });
});

describe('character references', () => {
  it('become characters; markup characters stay escaped; CDATA and characters XML forbids stay as they were', () => {
    expect(decodeCharRefs('a&#233;b&#x41;&#38;&#60;&#x3E;&#34;&#39;')).toBe('aébA&amp;&lt;&gt;&quot;&apos;');
    expect(decodeCharRefs('&#1;&#xFFFE;&#xD800;<![CDATA[&#233;]]>&amp;#233;')).toBe('&#1;&#xFFFE;&#xD800;<![CDATA[&#233;]]>&amp;#233;');
  });
});

describe('BGG post dates', () => {
  it('become US Central wall time', () => {
    expect(centralTime('2026-01-05T10:00:00-06:00')).toBe('2026-01-05 10:00:00');
    expect(centralTime('2026-07-05T10:00:00-05:00')).toBe('2026-07-05 10:00:00');
    expect(centralTime('2026-07-05T15:00:00Z')).toBe('2026-07-05 10:00:00');
    expect(centralTime('2026-01-05T16:00:00+00:00')).toBe('2026-01-05 10:00:00');
  });
  it('keep both 1:30s of the night the clocks go back', () => {
    expect(centralTime('2026-11-01T01:30:00-05:00')).toBe('2026-11-01 01:30:00');
    expect(centralTime('2026-11-01T01:30:00-06:00')).toBe('2026-11-01 01:30:00');
  });
  it('take a date without an offset as Central already', () => {
    expect(centralTime('2026-01-05 10:00:00')).toBe('2026-01-05 10:00:00');
    expect(centralTime('2026-01-05T10:00:00')).toBe('2026-01-05 10:00:00');
  });
  it('are null when unreadable', () => {
    expect(centralTime('')).toBeNull();
    expect(centralTime('yesterday')).toBeNull();
  });
});

describe('the posts to save', () => {
  it('are those after the newest stored one, each once', () => {
    const a = (articleId: number) => ({ articleId, userName: 'x', timeStamp: '2026-01-05 10:00:00', numEdits: 0, text: '' });
    expect(newPosts([a(5), a(6), a(7), a(6)], 5).map((p) => p.articleId)).toEqual([6, 7]);
    expect(newPosts([a(5)], null).map((p) => p.articleId)).toEqual([5]);
    expect(JSON.parse(postsJson([a(6)]))).toEqual([{ article_id: 6, user_name: 'x', time_stamp: '2026-01-05 10:00:00', text: '', num_edits: 0 }]);
  });
});

describe('saving a long thread', () => {
  it('goes in parts under the size limit, a too-long post alone, and at least one part', () => {
    const a = (articleId: number, text: string) => ({ articleId, userName: 'x', timeStamp: '2026-01-05 10:00:00', numEdits: 0, text });
    const one = postsJson([a(1, 'x'.repeat(50))]).length;
    const parts = savingParts([a(1, 'x'.repeat(50)), a(2, 'x'.repeat(50)), a(3, 'x'.repeat(50)), a(4, 'y'.repeat(500))], one * 2 + 5);
    expect(parts.map((p) => (JSON.parse(p) as { article_id: number }[]).map((x) => x.article_id))).toEqual([[1, 2], [3], [4]]);
    expect(savingParts([])).toEqual(['[]']);
  });
});

describe("the collector's BGG request", () => {
  it('asks the XML API for the posts from the newest stored one, with the User-Agent and token', async () => {
    const seen: { url: string; headers: Record<string, string>; redirect?: string }[] = [];
    const fake: typeof fetch = async (input, init) => {
      seen.push({ url: String(input), headers: init?.headers as Record<string, string>, redirect: init?.redirect as string });
      return new Response(thread(), { status: 200 });
    };
    const xml = await bggThreadFetcher('tok', fake)(123, 456);
    expect(xml).toBe(thread());
    expect(seen).toEqual([
      {
        url: 'https://boardgamegeek.com/xmlapi2/thread?id=123&minarticleid=456',
        headers: { 'User-Agent': 'CassandraWerewolf/1.0 https://cassandrawerewolf.com', Authorization: 'Bearer tok' },
        redirect: 'manual',
      },
    ]);
    expect(BGG_USER_AGENT).toBe('CassandraWerewolf/1.0 https://cassandrawerewolf.com');
  });
  it('gives null when BGG answers anything but 200', async () => {
    const fake: typeof fetch = async () => new Response('busy', { status: 429 });
    expect(await bggThreadFetcher('tok', fake)(1, 0)).toBeNull();
  });
});

describe('a collector round', () => {
  const log: string[] = [];
  const scanned: number[] = [];
  const threads: Record<number, string | null> = {};
  const deps = {
    fetchThread: async (threadId: number) => {
      if (threadId === 999) throw new Error('boom');
      return threads[threadId] ?? null;
    },
    scanVotes: async (gameId: number) => {
      scanned.push(gameId);
      return { updatedTally: gameId === 1 ? 1 : 0 };
    },
    log: (line: string) => log.push(line),
  };
  beforeEach(() => {
    calls.length = 0;
    log.length = 0;
    scanned.length = 0;
    threads[101] = thread(article(5, 'Jc A', 'oldtext'), article(6, 'Jc A', 'newtext'), article(7, 'Jc Ghost', 'whotext'));
    threads[102] = null;
    answers = {
      collector_due_games: () => [
        { game_id: 1, thread_id: 101, last_article: 5, auto_vt: 'lhlv', final: 0 },
        { game_id: 2, thread_id: 999, last_article: null, auto_vt: 'lhlv', final: 0 },
        { game_id: 3, thread_id: 102, last_article: 9, auto_vt: 'No', final: '1' },
      ],
      collector_save_posts: (p) => {
        const posts = JSON.parse(String(p[2])) as { article_id: number; user_name: string }[];
        const unknown = posts.filter((x) => x.user_name === 'Jc Ghost').map((x) => x.article_id);
        return [{ inserted: posts.length - unknown.length, already_stored: 0, unknown: unknown.length > 0 ? unknown : null }];
      },
    };
  });

  it('saves the new posts, logs skipped names, goes on after a failure and scans vote-counter games', async () => {
    const r = await collectRound(deps);
    const saves = calls.filter((c) => c.name === 'collector_save_posts');
    expect(saves.map((c) => [c.params[0], c.params[1], (JSON.parse(String(c.params[2])) as { article_id: number }[]).map((p) => p.article_id)])).toEqual([
      [1, 0, [6, 7]],
      // BGG didn't answer: still marked collected (its last collection, for game 3).
      [3, 1, []],
    ]);
    expect(r.games.map((g) => ({ id: g.gameId, inserted: g.inserted, unknown: g.unknown, fetched: g.fetched, error: g.error ?? null, tally: g.tallyWaiting }))).toEqual([
      { id: 1, inserted: 1, unknown: [7], fetched: true, error: null, tally: true },
      { id: 2, inserted: 0, unknown: [], fetched: false, error: 'boom', tally: false },
      { id: 3, inserted: 0, unknown: [], fetched: false, error: null, tally: false },
    ]);
    expect(scanned).toEqual([1]);
    expect(log).toContain('[collect] game 1: post 7 skipped: its BGG name has no account');
    expect(log).toContain('[collect] game 2: failed: boom');
    expect(log).toContain("[collect] game 3: BGG didn't answer for thread 102");
    expect(log.at(-1)).toMatch(
      /^\[collect\] round: 3 games \(1 last collections\), 1 new posts, 1 skipped \(BGG name has no account\), 2 not fetched, 1 failed, 1 tallies changed \(0 posted, 1 waiting\), \d+\.\d s$/,
    );
    // Nothing in the log but ids and counts: no names, no post text.
    expect(log.join('\n')).not.toMatch(/Jc |oldtext|newtext|whotext/);
  });

  it('posts a changed tally in reply to the newest post seen; a failure keeps it waiting', async () => {
    answers.collector_due_games = () => [{ game_id: 1, thread_id: 101, last_article: 5, auto_vt: 'lhv', final: 0 }];
    const asked: unknown[] = [];
    const r = await collectRound({ ...deps, postTally: async (t) => (asked.push(t), 'sent') });
    expect(asked).toEqual([{ gameId: 1, threadId: 101, replyTo: 7 }]);
    expect(r.games[0]!.tallyPost).toBe('sent');
    expect(log.at(-1)).toMatch(/1 tallies changed \(1 posted, 0 waiting\)/);
    const failed = await collectRound({ ...deps, postTally: async () => Promise.reject(new Error('down')) });
    expect(failed.games[0]!.tallyPost).toBe('failed');
    expect(log).toContain('[collect] game 1: tally post failed: down');
    expect(log.at(-1)).toMatch(/1 tallies changed \(0 posted, 1 waiting\)/);
  });

  it('collects one named game', async () => {
    await collectRound(deps, 3);
    expect(calls[0]).toEqual({ name: 'collector_due_games', params: [3] });
  });

  it('a vote scan that fails is logged; the posts stay saved', async () => {
    answers.collector_due_games = () => [{ game_id: 1, thread_id: 101, last_article: 5, auto_vt: 'lhv', final: 0 }];
    const r = await collectRound({ ...deps, scanVotes: async () => Promise.reject(new Error('scan broke')) });
    expect(r.games[0]).toMatchObject({ inserted: 1, error: 'vote scan: scan broke' });
    expect(log).toContain('[collect] game 1: vote scan failed: scan broke');
  });
});

describe('the jobs service', () => {
  const log: string[] = [];
  let pings = 0;
  let stats = 0;
  const ping: typeof fetch = async () => {
    pings++;
    return new Response('ok');
  };
  const deps = { fetchThread: async () => null, scanVotes: async () => ({ updatedTally: null }), log: (l: string) => log.push(l) };
  beforeEach(() => {
    log.length = 0;
    pings = 0;
    stats = 0;
    answers = { collector_due_games: () => [] };
  });
  afterEach(() => vi.useRealTimers());

  it('runs rounds with a pause, pings after each, works out the stats hourly, and stops after the round in progress', async () => {
    const stop = new AbortController();
    let rounds = 0;
    answers.collector_due_games = () => {
      if (++rounds === 3) stop.abort();
      return [];
    };
    const n = await runService({
      deps, signal: stop.signal, roundMs: 5, heartbeatUrl: 'https://example.invalid/hb', statsEveryMs: 3_600_000, fetch: ping,
      refreshStats: async () => ++stats,
    });
    expect(n).toBe(3);
    expect(pings).toBe(3);
    expect(stats).toBe(1);
    expect(log[0]).toBe('[jobs] started');
    expect(log.at(-1)).toBe('[jobs] stopped cleanly after 3 rounds');
  });

  it("doesn't ping when the round couldn't reach the database, and a stop ends the pause at once", async () => {
    const stop = new AbortController();
    answers.collector_due_games = () => {
      throw new Error('database down');
    };
    const started = Date.now();
    const run = runService({ deps, signal: stop.signal, roundMs: 60_000, heartbeatUrl: 'https://example.invalid/hb', statsEveryMs: 0, fetch: ping });
    await new Promise((r) => setTimeout(r, 20));
    stop.abort();
    expect(await run).toBe(1);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(pings).toBe(0);
    expect(log).toContain('[collect] round failed: database down');
  });

  it('runs the start tasks before the collector and the others after it, each in its own try/catch, ringing after each part', async () => {
    const stop = new AbortController();
    const order: string[] = [];
    answers.collector_due_games = () => {
      order.push('collect');
      return [];
    };
    const n = await runService({
      deps, signal: stop.signal, roundMs: 5, statsEveryMs: 0,
      tasks: [
        { name: 'automod', run: async () => void order.push('automod') },
        { name: 'physics', at: 'start', run: async () => {
          order.push('physics');
          throw new Error('physics broke');
        } },
        { name: 'later', at: 'end', run: async () => {
          order.push('later');
          stop.abort();
        } },
      ],
      ring: async () => void order.push('ring'),
    });
    expect(n).toBe(1);
    expect(order).toEqual(['physics', 'ring', 'collect', 'automod', 'later', 'ring']);
    expect(log).toContain('[physics] round failed: physics broke');
  });

  it('runs the BGG outbox in its own faster loop; a failed outbox round is logged and the loop goes on; a stop ends both', async () => {
    const stop = new AbortController();
    let outboxRounds = 0;
    const run = runService({
      deps, signal: stop.signal, roundMs: 60_000, statsEveryMs: 0, outboxMs: 2,
      outbox: async () => {
        if (++outboxRounds === 2) throw new Error('outbox broke');
      },
    });
    await new Promise((r) => setTimeout(r, 60));
    stop.abort();
    expect(await run).toBe(1);
    expect(outboxRounds).toBeGreaterThan(2);
    expect(log).toContain('[bgg] outbox round failed: outbox broke');
    expect(log.at(-1)).toBe('[jobs] stopped cleanly after 1 rounds');
  });
});
