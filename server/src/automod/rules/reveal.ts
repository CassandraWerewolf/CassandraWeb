// What the thread is told when a seat dies (old role_reveal), as the
// template's owner set it (Decision K). It is shown when the template
// reveals roles, while a passive priest lives, or for a White Hat (the
// attribute or the role); then the dead seat's role says how: its role,
// its side, both, nothing, or the owner's words.
//
// Fixed old bug 7: the passive priest and the White Hat role are found by
// the role played now, promoted ones too.

import { roleName, seatRole, withArticle, type RuleSeat, type RuleTemplate } from './model.ts';

/**
 * The reveal line for a dead seat ('' for none). `before` is the game as it
 * was before this step's deaths: a passive priest dying in the same post
 * still reveals, as in the old code.
 *
 * @param template - the game's template (reveal setting and roles)
 * @param dead - the seat that died
 * @param before - the seats as they were before this step's deaths
 * @returns the reveal line, or '' when nothing is revealed
 */
export function revealText(template: RuleTemplate, dead: RuleSeat, before: readonly RuleSeat[]): string {
  const r = seatRole(dead, template);
  if (!r) return '';
  const show =
    template.roleReveal ||
    (template.priest === 'passive' && before.some((s) => s.alive && seatRole(s, template)?.key === 'priest')) ||
    dead.attributes.includes('White Hat') ||
    r.key === 'white_hat';
  if (!show) return '';
  const name = dead.name;
  const reveal = r.role.revealAs;
  switch (reveal.kind) {
    case 'none':
      return '';
    case 'role':
      return `${name} was ${withArticle(roleName(r.key))}\n`;
    case 'side':
      return `${name} was ${r.side}\n`;
    case 'both':
      return `${name} was ${withArticle(`${r.side} ${roleName(r.key)}`)}\n`;
    case 'text':
      return `${name} was ${reveal.text}\n`;
  }
}
