// Picks an icon for a game action by its name (moderators name actions freely).
const ICONS: [RegExp, string][] = [
  [/kill|attack|shoot|poison|lynch|hunt/i, 'mdi-sword'],
  [/protect|guard|save|heal|shield/i, 'mdi-shield-outline'],
  [/investigat|peek|see|watch|track|inspect|scry/i, 'mdi-eye-outline'],
  [/resurrect|revive|raise/i, 'mdi-auto-fix'],
]

export const actionIcon = (desc: string | null | undefined): string => ICONS.find(([re]) => re.test(desc ?? ''))?.[1] ?? 'mdi-lightning-bolt'
