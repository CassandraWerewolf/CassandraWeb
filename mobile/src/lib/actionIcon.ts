import { mdiAutoFix, mdiEyeOutline, mdiLightningBolt, mdiShieldOutline, mdiSword } from '@mdi/js'
// Picks an icon for a game action by its name (moderators name actions freely).
const ICONS: [RegExp, string][] = [
  [/kill|attack|shoot|poison|lynch|hunt/i, mdiSword],
  [/protect|guard|save|heal|shield/i, mdiShieldOutline],
  [/investigat|peek|see|watch|track|inspect|scry/i, mdiEyeOutline],
  [/resurrect|revive|raise/i, mdiAutoFix],
]

/** The icon for an action's name, or a lightning bolt when none fits. */
export const actionIcon = (desc: string | null | undefined): string => ICONS.find(([re]) => re.test(desc ?? ''))?.[1] ?? mdiLightningBolt
