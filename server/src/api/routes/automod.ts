// Automod templates (shapes and the list: cassy-shared/api automod.ts).
// Every one needs a login; anyone logged in may read, make, copy and import
// templates. Who may change one, and when, is decided in SQL (the owner or a
// level 1 admin, in Edit mode). Templates are public to anyone logged in, so
// "you may not" answers 403 here.
//
// Step 9: starting a game (anyone logged in, from a template they may
// start; a thread id is looked up on BGG first, as the game editor does: no
// such thread answers 400 bad_thread, BGG not answering 502 bgg_error) and
// the admin automod page (level 1).

import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  AM_IMPORT_MAX_BYTES,
  AmAdminGames,
  AmAdminPost,
  AmAdminPosted,
  AmAdminResume,
  AmGameCreate,
  AmGameCreated,
  AmModeInput,
  AmRole,
  AmRulesetInput,
  AmStartable,
  AmTemplate,
  AmTemplateCreate,
  AmTemplateDocument,
  AmTemplateInfoInput,
  AmTemplateList,
  NewId,
} from 'cassy-shared/api';
import { z } from 'zod';
import { adminAutomodGames, createAutomodGame, postToAutomodGames, resumeAutomodGame, startableTemplates } from '../../automod/games.ts';
import type { ThreadChecker } from '../../bgg/thread.ts';
import {
  copyRole,
  copyTemplate,
  createTemplate,
  deleteRole,
  deleteTemplate,
  exportTemplate,
  getTemplate,
  importTemplate,
  listTemplates,
  saveRole,
  setMode,
  setRuleset,
  setTemplateInfo,
} from '../../automod/templates.ts';
import { apiError } from '../errors.ts';
import { answer, body, idParam } from '../shapes.ts';

const tools = { config: { login: true } } as const;
const admins = { config: { maxLevel: 1, refusals: { not_allowed: 403 } } } as const;
const importing = { ...tools, bodyLimit: AM_IMPORT_MAX_BYTES } as const;
const Ok = z.object({ ok: z.literal(true) });

const INFO = 'Send any of name (1-80 characters), description, players (0-50), playerSets (1-10 numbers), roleReveal, randomN0, randomTinker, randomWhiteHat (true or false) and priest (none, choose, daykill, all, passive).';
const ROLE = 'Send a whole role: role (a catalog key such as "seer"), side, targets, action, group, n0Knows, n0View, view, revealAs, attribute, attributeHidden, parity, promoteOnDeathOf, keepParityOnPromotion and set.';
const DOCUMENT = 'Send an automod template file: format "cassandra-automod-template", version 1, its settings, ruleset and roles (at most 1 MB).';
const GAME =
  'Send templateId, title (1 to 189 characters), threadId (or null: Cassandra makes the thread), tieBreak (lhv or lhlv), ' +
  'deadlines (speed Standard with dusk and dawn, two different times like "16:00"; or Fast with dayMinutes and nightMinutes), ' +
  'startsWhenFull, start (a UTC time, or null when it starts when full) and weekends (true or false).';

/** The answer to a new automod game while automod is switched off (409 `automod_off`). */
export const AUTOMOD_OFF = "Cassandra isn't running automod games right now, so a new one can't be started. Please try again later.";

/**
 * Looks a thread up on BGG; answers the request itself (and returns false) unless it's there.
 *
 * @param check - the BGG thread lookup
 * @param threadId - the thread
 * @param reply - the request's reply, for the refusal
 * @returns true when the thread is on BGG
 */
async function threadFound(check: ThreadChecker, threadId: number, reply: FastifyReply): Promise<boolean> {
  const found = await check(threadId);
  if (found === 'found') return true;
  if (found === 'missing') {
    void reply.code(400).send(apiError('bad_thread', "There's no BGG thread with that number."));
  } else {
    void reply.code(502).send(apiError('bgg_error', "BGG couldn't be reached to check the thread. Please try again later."));
  }
  return false;
}

/**
 * The automod template endpoints under /api/automod/templates: list, read,
 * create, change, copy, delete, modes, roles, export and import; starting a
 * game; and the admin automod page.
 *
 * @param api - the /api scope to add the routes to
 * @param checkThread - looks a BGG thread up (a test gives a fake)
 * @param automodOn - automod is switched on (CASSY_AUTOMOD=on); when off,
 *   POST /api/automod/games answers 409 `automod_off` (Todd, 2026-12-25)
 */
export function automodRoutes(api: FastifyInstance, checkThread: ThreadChecker, automodOn: boolean): void {
  const base = '/automod/templates';
  const tpl = (req: Parameters<typeof idParam>[0]) => idParam(req, 'id');
  const role = (req: Parameters<typeof idParam>[0]) => idParam(req, 'role');

  api.get(base, tools, async (req) => answer(AmTemplateList, await listTemplates(req.auth)));
  api.post(base, tools, async (req) => answer(NewId, await createTemplate(req.auth, body(req, AmTemplateCreate, `A new template needs a name. ${INFO}`))));
  api.post(`${base}/import`, importing, async (req) => answer(NewId, await importTemplate(req.auth, body(req, AmTemplateDocument, DOCUMENT))));

  api.get(`${base}/:id`, tools, async (req) => answer(AmTemplate, await getTemplate(req.auth, tpl(req))));
  api.put(`${base}/:id/info`, tools, async (req) => answer(Ok, await setTemplateInfo(req.auth, tpl(req), body(req, AmTemplateInfoInput, INFO))));
  api.put(`${base}/:id/ruleset`, tools, async (req) => {
    const r = body(req, AmRulesetInput, 'Send ruleset: the rules post, at most 100,000 characters.');
    return answer(Ok, await setRuleset(req.auth, tpl(req), r.ruleset));
  });
  api.put(`${base}/:id/mode`, tools, async (req) => {
    const m = body(req, AmModeInput, 'Send mode: Edit, Test or Active.');
    return answer(Ok, await setMode(req.auth, tpl(req), m.mode));
  });
  api.post(`${base}/:id/copy`, tools, async (req) => answer(NewId, await copyTemplate(req.auth, tpl(req))));
  api.delete(`${base}/:id`, tools, async (req) => answer(Ok, await deleteTemplate(req.auth, tpl(req))));

  api.get(`${base}/:id/export`, tools, async (req, reply) => {
    const doc = await exportTemplate(req.auth, tpl(req));
    void reply.header('Content-Disposition', `attachment; filename="automod-template-${tpl(req)}.json"`);
    return answer(AmTemplateDocument, doc);
  });

  api.post(`${base}/:id/roles`, tools, async (req) => answer(NewId, await saveRole(req.auth, tpl(req), null, body(req, AmRole, ROLE))));
  api.put(`${base}/:id/roles/:role`, tools, async (req) => answer(NewId, await saveRole(req.auth, tpl(req), role(req), body(req, AmRole, ROLE))));
  api.delete(`${base}/:id/roles/:role`, tools, async (req) => answer(Ok, await deleteRole(req.auth, tpl(req), role(req))));
  api.post(`${base}/:id/roles/:role/copy`, tools, async (req) => answer(NewId, await copyRole(req.auth, tpl(req), role(req))));

  // Starting a game (step 9).
  api.get('/automod/start', tools, async (req) => answer(AmStartable, await startableTemplates(req.auth)));
  api.post('/automod/games', tools, async (req, reply) => {
    // Nothing would run the game: refuse before anything is checked or written.
    if (!automodOn) return reply.code(409).send(apiError('automod_off', AUTOMOD_OFF));
    const g = body(req, AmGameCreate, GAME);
    if (g.threadId !== null && !(await threadFound(checkThread, g.threadId, reply))) return reply;
    return answer(AmGameCreated, await createAutomodGame(req.auth, g));
  });

  // The admin automod page (step 9, level 1).
  api.get('/admin/automod-games', admins, async (req) => answer(AmAdminGames, await adminAutomodGames(req.auth)));
  api.post('/admin/automod-games/:id/resume', admins, async (req) => {
    const r = body(req, AmAdminResume, 'Send postId: the BGG article id of the post if you found it in the thread, or null to post it again.');
    return answer(Ok, await resumeAutomodGame(req.auth, idParam(req, 'id'), r.postId));
  });
  api.post('/admin/automod-post', admins, async (req) => {
    const p = body(req, AmAdminPost, 'Send message: the post, 1 to 10,000 characters.');
    return answer(AmAdminPosted, await postToAutomodGames(req.auth, p.message));
  });
}
