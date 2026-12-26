// Views (old get_view_result): what a view of a seat tells the viewer, by the
// viewing role's settings. A view sees the role the target was dealt and its
// side (a promotion doesn't show), as the old code read Players.role_id.
//
// Tinker turns a hit into a miss and a miss into a hit, except for a view
// that hits everyone (old bug 1: the old comparison made every Tinker view
// a hit).

import { blockedSeats } from './blocks.ts';
import type { TemplateRole, RuleOrder, RuleSeat, RuleTemplate } from './model.ts';
import { latestOrder, roleName, seatRole, withArticle } from './model.ts';

/**
 * Whether a view of the target is a hit, before the result is worded (a
 * Tinker target reverses it).
 *
 * @param view - the viewer's view
 * @param target - the seat viewed
 * @param template - the game's template
 * @returns true for a hit
 */
export function viewHits(view: NonNullable<TemplateRole['view']>, target: RuleSeat, template: RuleTemplate): boolean {
  const dealt = seatRole(target, template)?.dealt;
  if (view.hits === 'all') return true;
  const hit = dealt !== undefined && view.hits.includes(dealt.role);
  return target.attributes.includes('Tinker') ? !hit : hit;
}

/**
 * The view's result, for the viewer's moderator chat.
 *
 * @param viewer - the viewer's role (with its view)
 * @param target - the seat viewed
 * @param template - the game's template
 * @returns the line ("P3 is a Werewolf.")
 */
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
/** A priest's line when there was no death to view. */
export const NO_PRIEST_VIEW = 'There was no death for you to view.';

/**
 * The views at dawn ending night `day`, for each seat's moderator chat (old
 * dawn branch of bin/automod.pl):
 *   - each living seat whose role views, and each living Random Role Seer
 *     (its target chosen at the day kill), views its newest View order's
 *     seat; none or canceled: NO_VIEW_ORDER;
 *   - priests of type "daykill" or "all" get a view of each seat in their
 *     Day Kill View (and, for "all", Night Kill View) orders;
 *   - a seat a witch blocked gets VIEW_BLOCKED instead.
 * The views see the target's dealt role; the viewer's role is the one it
 * plays now (old bug 7: promoted seers and Random Role Seers were missed).
 *
 * @param template - the game's template
 * @param seats - the game's seats
 * @param orders - the game's orders
 * @param day - the night that is ending
 * @returns the lines, each for a seat's moderator chat
 */
export function dawnViews(template: RuleTemplate, seats: readonly RuleSeat[], orders: readonly RuleOrder[], day: number): { seatId: number; text: string }[] {
  const blocked = blockedSeats(template, seats, orders, day);
  const byId = new Map(seats.map((s) => [s.id, s]));
  const out: { seatId: number; text: string }[] = [];
  for (const s of seats) {
    const r = seatRole(s, template);
    if (!s.alive || !r) continue;
    const viewer = r.role;
    if (viewer.action === 'View' || r.key === 'random_role_seer') {
      if (blocked.has(s.id)) {
        out.push({ seatId: s.id, text: VIEW_BLOCKED });
      } else {
        const target = byId.get(latestOrder(orders, s.id, 'View', day)?.targetSeat ?? -1);
        out.push({ seatId: s.id, text: target ? viewText(viewer, target, template) : NO_VIEW_ORDER });
      }
    }
    if (r.key === 'priest' && (template.priest === 'daykill' || template.priest === 'all')) {
      const actions = template.priest === 'all' ? ['Day Kill View', 'Night Kill View'] : ['Day Kill View'];
      const targets = [...new Set(orders.filter((o) => o.seatId === s.id && o.day === day && actions.includes(o.action)).map((o) => o.targetSeat))];
      const seen = targets.flatMap((t) => (t !== null && byId.has(t) ? [byId.get(t)!] : []));
      if (blocked.has(s.id)) out.push({ seatId: s.id, text: VIEW_BLOCKED });
      else if (seen.length === 0) out.push({ seatId: s.id, text: NO_PRIEST_VIEW });
      else for (const t of seen) out.push({ seatId: s.id, text: viewText(viewer, t, template) });
    }
  }
  return out;
}
