// Views (old get_view_result): what a view of a seat tells the viewer, by the
// viewing role's settings. A view sees the role the target was dealt and its
// side (a promotion doesn't show), as the old code read Players.role_id.
//
// Tinker turns a hit into a miss and a miss into a hit, except for a view
// that hits everyone (old bug 1: the old comparison made every Tinker view
// a hit).

import type { TemplateRole, RuleSeat, RuleTemplate } from './model.ts';
import { roleName, seatRole, withArticle } from './model.ts';

/** Whether a view of the target is a hit, before the result is worded. */
export function viewHits(view: NonNullable<TemplateRole['view']>, target: RuleSeat, template: RuleTemplate): boolean {
  const dealt = seatRole(target, template)?.dealt;
  if (view.hits === 'all') return true;
  const hit = dealt !== undefined && view.hits.includes(dealt.role);
  return target.attributes.includes('Tinker') ? !hit : hit;
}

/** The view's result, for the viewer's moderator chat. */
export function viewText(viewer: TemplateRole, target: RuleSeat, template: RuleTemplate): string {
  const view = viewer.view;
  const dealt = seatRole(target, template)?.dealt;
  if (!view || !dealt) return `You can't determine anything about ${target.name}.`;
  const hit = viewHits(view, target, template);
  const name = target.name;
  switch (view.show.kind) {
    case 'role':
      return hit ? `${name} is ${withArticle(roleName(dealt.role))}.` : `You cannot determine ${name}'s role.`;
    case 'side':
      return hit ? `${name} is ${dealt.side}.` : `You cannot determine ${name}'s side.`;
    case 'named':
      return `${name} is ${hit ? '' : 'not '}${withArticle(roleName(view.show.role))}.`;
    case 'text':
      return `${name} is ${hit ? '' : 'not '}${view.show.text}.`;
  }
}

/** The line when a seat had a view but chose no one. */
export const NO_VIEW_ORDER = "You didn't choose anyone to view.";
/** The line when a witch blocked the view. */
export const VIEW_BLOCKED = 'A witch blocked your view.';
