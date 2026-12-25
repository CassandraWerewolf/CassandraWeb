// Automod templates (shapes and the list: cassy-shared/api automod.ts).
// Every one needs a login; anyone logged in may read, make, copy and import
// templates. Who may change one, and when, is decided in SQL (the owner or a
// level 1 admin, in Edit mode). Templates are public to anyone logged in, so
// "you may not" answers 403 here.

import type { FastifyInstance } from 'fastify';
import {
  AM_IMPORT_MAX_BYTES,
  AmModeInput,
  AmRole,
  AmRulesetInput,
  AmTemplate,
  AmTemplateCreate,
  AmTemplateDocument,
  AmTemplateInfoInput,
  AmTemplateList,
  NewId,
} from 'cassy-shared/api';
import { z } from 'zod';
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
import { answer, body, idParam } from '../shapes.ts';

const tools = { config: { login: true } } as const;
const importing = { ...tools, bodyLimit: AM_IMPORT_MAX_BYTES } as const;
const Ok = z.object({ ok: z.literal(true) });

const INFO = 'Send any of name (1-80 characters), description, players (0-50), playerSets (1-10 numbers), roleReveal, randomN0, randomTinker, randomWhiteHat (true or false) and priest (none, choose, daykill, all, passive).';
const ROLE = 'Send a whole role: role (a catalog key such as "seer"), side, targets, action, group, n0Knows, n0View, view, revealAs, attribute, attributeHidden, parity, promoteOnDeathOf, keepParityOnPromotion and set.';
const DOCUMENT = 'Send an automod template file: format "cassandra-automod-template", version 1, its settings, ruleset and roles (at most 1 MB).';

/**
 * The automod template endpoints under /api/automod/templates: list, read,
 * create, change, copy, delete, modes, roles, export and import.
 *
 * @param api - the /api scope to add the routes to
 */
export function automodRoutes(api: FastifyInstance): void {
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
}
