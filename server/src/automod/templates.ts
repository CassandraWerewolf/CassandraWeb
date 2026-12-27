// Automod templates (docs/rebuild/automod-plan.md, section 3): the editor's
// reads and changes. Each change is one procedure (sql/procedures/automod/),
// which checks who may and when (am_template_lock: the owner or a level 1
// admin, in Edit mode). Node turns roles between the database's form
// (Cassandra role ids) and the API's (catalog keys), cleans descriptions,
// and works out what the asker may do from the facts the procedure sends.

import type { AmRole, AmTemplate, AmTemplateList, AmTemplateDocument as AmTemplateDocumentType } from 'cassy-shared/api';
import { AmTemplateDocument, type AmTemplateCreate, type AmTemplateInfoInput } from 'cassy-shared/api';
import { parsePlayerSets, roleFromRow, roleToRow, toDocument, type AmRoleRow, type TemplateMode as AmMode } from 'cassy-shared/automod';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { cleanedText } from '../players/pages.ts';
import { PermissionDenied } from '../permissions.ts';
import { STARTER_RULESET } from './texts.ts';

/** The answer of a change with nothing else to say. */
type Ok = { ok: true };
const OK: Ok = { ok: true };

/**
 * The logged-in user's id.
 *
 * @param auth - the request's login
 * @returns the user's id
 * @throws PermissionDenied when no one is logged in
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);
/** A comparison comes as 1 or 0 (or, inside JSON, true or false). */
const bool = z.union([z.boolean(), z.number(), z.string()]).transform((v) => v === true || Number(v) === 1);
const num = z.coerce.number();
const NewIdRow = z.object({ id: num });

/** A template role as am_roles_json sends it. */
export const RoleRow = z.object({
  id: num,
  usedByGames: bool,
  roleId: num,
  side: z.enum(['Good', 'Evil', 'Other']),
  gameAction: z.enum(['none', 'alive', 'dead', 'all']),
  actionDesc: z.enum(['Kill', 'View', 'Guard', 'Protect', 'Block']).nullable(),
  groupName: z.string().nullable(),
  n0ViewKind: z.enum(['none', 'user_choice', 'random']),
  viewHitsAll: bool,
  viewShow: z.enum(['role', 'side', 'named', 'text']).nullable(),
  viewShowRoleId: num.nullable(),
  viewShowText: z.string().nullable(),
  revealKind: z.enum(['none', 'role', 'side', 'both', 'text']),
  revealText: z.string().nullable(),
  attribute: z.enum(['Brutal', 'Tough', 'Tinker', 'White Hat']).nullable(),
  aHidden: bool,
  parity: bool,
  promotionParity: z.enum(['yes', 'no']),
  requireRole: num,
  n0Knows: z.array(num),
  n0ViewExclude: z.array(num),
  viewHits: z.array(num),
  promotion: z.array(num),
});
/** A template role as am_roles_json sends it, checked: see {@link RoleRow}. */
export type RoleRow = z.infer<typeof RoleRow>;

/** am_template_get's row. */
const TemplateRow = z.object({
  id: num,
  owner_id: num,
  owner_name: z.string(),
  name: z.string(),
  description: z.string(),
  players: num,
  player_sets: z.string(),
  role_reveal: bool,
  random_n0: bool,
  priest: z.enum(['none', 'choose', 'daykill', 'all', 'passive']),
  random_tinker: bool,
  random_whitehat: bool,
  ruleset: z.string(),
  mode: z.enum(['Edit', 'Test', 'Active']),
  is_owner: bool,
  is_admin: bool,
  unfinished_games: num,
  problem: z.string().nullable(),
  roles: json(z.array(RoleRow)),
  games: json(
    z.array(
      z.object({ id: num, number: num.nullable(), title: z.string(), threadId: num.nullable(), status: z.string(), winner: z.enum(['Good', 'Evil', 'Other']).nullable() }),
    ),
  ),
});
type TemplateRow = z.infer<typeof TemplateRow>;

const ListRow = z.object({ id: num, name: z.string(), owner_id: num, owner_name: z.string(), players: num, mode: z.enum(['Edit', 'Test', 'Active']), games: num });

/**
 * Every template, for the templates page.
 *
 * @param auth - the request's login (anyone logged in)
 * @returns each template's id, name, owner, players, mode and game count
 * @throws PermissionDenied when no one is logged in
 */
export async function listTemplates(auth: RequestAuth): Promise<AmTemplateList> {
  const rows = await callProc(auth.account, 'am_templates_list', [requireUser(auth)]);
  return rows.map((r) => {
    const t = ListRow.parse(r);
    return { id: t.id, name: t.name, ownerId: t.owner_id, ownerName: t.owner_name, players: t.players, mode: t.mode, games: t.games };
  });
}

/**
 * What the asker may do (the old pages' rules, now enforced: Decision I).
 * The procedures check the same again.
 *
 * @param t - the template's mode, the asker's standing and its games
 * @returns what the asker may do: edit, copy roles, delete, the modes it may move to, start a game
 */
export function templateCan(t: Pick<TemplateRow, 'mode' | 'is_owner' | 'is_admin' | 'unfinished_games' | 'problem'> & { games: number }): AmTemplate['can'] {
  const changer = t.is_owner || t.is_admin;
  const edit = t.mode === 'Edit';
  const modes: AmMode[] = [];
  if (changer) {
    if (edit && t.is_admin && t.problem === null) modes.push('Test');
    if (t.mode === 'Test') modes.push('Active');
    if (t.mode === 'Active') modes.push('Test');
    if (!edit && t.unfinished_games === 0) modes.push('Edit');
  }
  return {
    edit: changer && edit,
    copyRoles: t.is_owner && edit,
    delete: changer && edit && t.games === 0,
    modes,
    start: t.mode === 'Active' || (t.mode === 'Test' && changer),
  };
}

/**
 * am_template_get's row, checked.
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @returns the row
 * @throws ProcRefusal am_template_not_found; PermissionDenied when no one is logged in
 */
async function loadTemplate(auth: RequestAuth, templateId: number): Promise<TemplateRow> {
  const rows = await callProc(auth.account, 'am_template_get', [requireUser(auth), templateId]);
  return TemplateRow.parse(rows[0]);
}

/**
 * A role from the database's form to the API's (catalog keys).
 *
 * @param r - the role as am_roles_json sends it
 * @returns the API's role, with its id and whether a game used it
 */
export function apiRole(r: RoleRow): AmRole & { id: number; usedByGames: boolean } {
  const { id, usedByGames, ...row } = r;
  return { ...roleFromRow(row as AmRoleRow), id, usedByGames };
}

/**
 * One template whole, with what you may do.
 *
 * @param auth - the request's login (anyone logged in)
 * @param templateId - the template (AM_template.id)
 * @returns the template, its roles and games, and what the asker may do
 * @throws ProcRefusal am_template_not_found; PermissionDenied when no one is logged in
 */
export async function getTemplate(auth: RequestAuth, templateId: number): Promise<AmTemplate> {
  const t = await loadTemplate(auth, templateId);
  const sets = parsePlayerSets(t.player_sets);
  return {
    id: t.id,
    ownerId: t.owner_id,
    ownerName: t.owner_name,
    name: t.name,
    description: cleanedText(t.description) ?? '',
    players: t.players,
    playerSets: sets.length > 0 ? sets : [0],
    roleReveal: t.role_reveal,
    randomN0: t.random_n0,
    priest: t.priest,
    randomTinker: t.random_tinker,
    randomWhiteHat: t.random_whitehat,
    ruleset: t.ruleset,
    mode: t.mode,
    roles: t.roles.map(apiRole),
    games: t.games,
    can: templateCan({ ...t, games: t.games.length }),
  };
}

/**
 * The info fields, with the description cleaned (a field not given stays out).
 *
 * @param info - the fields sent
 * @returns the same fields, the description's HTML cleaned
 */
function cleanInfo<T extends AmTemplateInfoInput>(info: T): T {
  return 'description' in info ? { ...info, description: cleanedText(info.description) ?? '' } : info;
}

/**
 * A new template of yours, in Edit mode, starting from the example rule set.
 *
 * @param auth - the request's login
 * @param info - its name and any other settings
 * @returns the new template's id
 * @throws ProcRefusal (bad_automod_value…); PermissionDenied when no one is logged in
 */
export async function createTemplate(auth: RequestAuth, info: AmTemplateCreate): Promise<{ id: number }> {
  const data = { ...cleanInfo(info), ruleset: STARTER_RULESET };
  const rows = await callProc(auth.account, 'am_template_create', [requireUser(auth), JSON.stringify(data)]);
  return NewIdRow.parse(rows[0]);
}

/**
 * Change a template's settings (only the fields given). Its owner or a level 1 admin, in Edit mode.
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @param info - the fields to change
 * @returns ok
 * @throws ProcRefusal (am_not_owner, am_not_in_edit, bad_automod_value…)
 */
export async function setTemplateInfo(auth: RequestAuth, templateId: number, info: AmTemplateInfoInput): Promise<Ok> {
  await callProc(auth.account, 'am_template_set_info', [requireUser(auth), templateId, JSON.stringify(cleanInfo(info))]);
  return OK;
}

/**
 * Replace a template's rule set. Its owner or a level 1 admin, in Edit mode.
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @param ruleset - the rule set's BBCode (at most 100,000 characters; empty clears it)
 * @returns ok
 * @throws ProcRefusal (am_not_owner, am_not_in_edit…)
 */
export async function setRuleset(auth: RequestAuth, templateId: number, ruleset: string): Promise<Ok> {
  await callProc(auth.account, 'am_template_set_ruleset', [requireUser(auth), templateId, ruleset]);
  return OK;
}

/**
 * Add a role to a template, or replace one. Its owner or a level 1 admin, in Edit mode.
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @param roleId - the role to replace (AM_roles.id), or null to add one
 * @param role - the whole role, in the API's form
 * @returns the role's id
 * @throws ProcRefusal (am_role_not_found, bad_automod_value…)
 */
export async function saveRole(auth: RequestAuth, templateId: number, roleId: number | null, role: AmRole): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'am_role_save', [requireUser(auth), templateId, roleId, JSON.stringify(roleToRow(role))]);
  return NewIdRow.parse(rows[0]);
}

/**
 * Remove a role from a template. Its owner or a level 1 admin, in Edit mode; not a role a game used.
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @param roleId - the role (AM_roles.id)
 * @returns ok
 * @throws ProcRefusal (am_role_not_found, role_in_use…)
 */
export async function deleteRole(auth: RequestAuth, templateId: number, roleId: number): Promise<Ok> {
  await callProc(auth.account, 'am_role_delete', [requireUser(auth), templateId, roleId]);
  return OK;
}

/**
 * Add a copy of one of a template's roles to it. Its owner only, in Edit mode.
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @param roleId - the role to copy (AM_roles.id)
 * @returns the copy's id
 * @throws ProcRefusal (am_copy_owner_only, am_role_not_found…)
 */
export async function copyRole(auth: RequestAuth, templateId: number, roleId: number): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'am_role_copy', [requireUser(auth), templateId, roleId]);
  return NewIdRow.parse(rows[0]);
}

/**
 * Move a template between Edit, Test and Active, by the editor's rules.
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @param mode - the mode to move to
 * @returns ok
 * @throws ProcRefusal (am_bad_mode_move, am_template_not_ready, am_test_needs_admin, am_games_running…)
 */
export async function setMode(auth: RequestAuth, templateId: number, mode: AmMode): Promise<Ok> {
  await callProc(auth.account, 'am_template_set_mode', [requireUser(auth), templateId, mode]);
  return OK;
}

/**
 * Copy any template as a new one of yours, in Edit mode, named "<name> (copy)".
 *
 * @param auth - the request's login
 * @param templateId - the template to copy (AM_template.id)
 * @returns the copy's id
 * @throws ProcRefusal am_template_not_found
 */
export async function copyTemplate(auth: RequestAuth, templateId: number): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'am_template_copy', [requireUser(auth), templateId]);
  return NewIdRow.parse(rows[0]);
}

/**
 * Remove a template with its roles. Its owner or a level 1 admin, in Edit mode, with no games.
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @returns ok
 * @throws ProcRefusal (am_not_owner, am_not_in_edit, am_template_in_use…)
 */
export async function deleteTemplate(auth: RequestAuth, templateId: number): Promise<Ok> {
  await callProc(auth.account, 'am_template_delete', [requireUser(auth), templateId]);
  return OK;
}

/**
 * The template as its JSON file (anyone logged in).
 *
 * @param auth - the request's login
 * @param templateId - the template (AM_template.id)
 * @returns the file's content
 * @throws ProcRefusal am_template_not_found
 */
export async function exportTemplate(auth: RequestAuth, templateId: number): Promise<AmTemplateDocumentType> {
  const t = await getTemplate(auth, templateId);
  return AmTemplateDocument.parse(toDocument(t));
}

/**
 * A new template of yours, in Edit mode, from a checked file.
 *
 * @param auth - the request's login
 * @param doc - the template file, checked against its schema
 * @returns the new template's id
 * @throws ProcRefusal bad_automod_value (a role the database refuses)
 */
export async function importTemplate(auth: RequestAuth, doc: AmTemplateDocumentType): Promise<{ id: number }> {
  const { roles, ...rest } = doc;
  const data = { ...cleanInfo(rest), roles: roles.map(roleToRow) };
  const rows = await callProc(auth.account, 'am_template_import', [requireUser(auth), JSON.stringify(data)]);
  return NewIdRow.parse(rows[0]);
}
