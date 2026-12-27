// Automod templates and games (src/api/automod.ts has the list and the rules).
import { z } from 'zod';
import {
  AmAdminGames,
  AmAdminPosted,
  AmGameCreated,
  AmStartable,
  AmTemplate,
  AmTemplateDocument,
  AmTemplateList,
  type AmGameCreate,
  type AmRole,
  type AmTemplateCreate,
  type AmTemplateInfoInput,
} from '../api/automod.ts';
import { NewId } from '../api/moderation.ts';
import type { TemplateMode } from '../automod/catalog.ts';
import { apiCall } from './http.ts';

/** The answer `{ok: true}`. */
const Ok = z.object({ ok: z.literal(true) });

/** Every template, by id. */
export const amTemplates = () => apiCall('GET', 'automod/templates', undefined, AmTemplateList);

/** One template whole: settings, rule set, roles, games, and what you may do. */
export const amTemplate = (id: number) => apiCall('GET', `automod/templates/${id}`, undefined, AmTemplate);

/** Makes a template, yours, in Edit mode; the rest of its settings take their defaults. */
export const amTemplateCreate = (body: AmTemplateCreate) => apiCall('POST', 'automod/templates', body, NewId);

/** Changes some of a template's settings (only those given). */
export const amTemplateSetInfo = (id: number, body: AmTemplateInfoInput) => apiCall('PUT', `automod/templates/${id}/info`, body, Ok);

/** Replaces a template's rule set (BBCode). */
export const amTemplateSetRuleset = (id: number, ruleset: string) => apiCall('PUT', `automod/templates/${id}/ruleset`, { ruleset }, Ok);

/** Adds a role to a template. */
export const amRoleAdd = (id: number, role: AmRole) => apiCall('POST', `automod/templates/${id}/roles`, role, NewId);

/** Replaces one of a template's roles. */
export const amRoleSet = (id: number, roleId: number, role: AmRole) => apiCall('PUT', `automod/templates/${id}/roles/${roleId}`, role, NewId);

/** Deletes a role (refused for one a past game used). */
export const amRoleDelete = (id: number, roleId: number) => apiCall('DELETE', `automod/templates/${id}/roles/${roleId}`, undefined, Ok);

/** Copies a role within its template (the owner only). */
export const amRoleCopy = (id: number, roleId: number) => apiCall('POST', `automod/templates/${id}/roles/${roleId}/copy`, undefined, NewId);

/** Moves a template to another mode. */
export const amTemplateSetMode = (id: number, mode: TemplateMode) => apiCall('PUT', `automod/templates/${id}/mode`, { mode }, Ok);

/** Copies a template: the copy is yours, in Edit mode. */
export const amTemplateCopy = (id: number) => apiCall('POST', `automod/templates/${id}/copy`, undefined, NewId);

/** Deletes a template (in Edit mode, with no games). */
export const amTemplateDelete = (id: number) => apiCall('DELETE', `automod/templates/${id}`, undefined, Ok);

/** A template as its JSON file. */
export const amTemplateExport = (id: number) => apiCall('GET', `automod/templates/${id}/export`, undefined, AmTemplateDocument);

/** Makes a template from a JSON file: yours, in Edit mode. */
export const amTemplateImport = (doc: unknown) => apiCall('POST', 'automod/templates/import', doc, NewId);

/** The templates you may start a game from. */
export const amStartable = () => apiCall('GET', 'automod/start', undefined, AmStartable);

/** Starts an automod game: a new game in Sign-up that Cassandra moderates. */
export const amGameCreate = (body: AmGameCreate) => apiCall('POST', 'automod/games', body, AmGameCreated);

/** The automod games still going (level 1). */
export const amAdminGames = () => apiCall('GET', 'admin/automod-games', undefined, AmAdminGames);

/** Resumes a stuck game: the post's article id if you found it in the thread, or null to post it again (level 1). */
export const amAdminResume = (gameId: number, postId: number | null) => apiCall('POST', `admin/automod-games/${gameId}/resume`, { postId }, Ok);

/** Cassandra posts a message in every automod game still going (level 1). */
export const amAdminPost = (message: string) => apiCall('POST', 'admin/automod-post', { message }, AmAdminPosted);
