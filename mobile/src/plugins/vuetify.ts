import '@fontsource-variable/fraunces/full.css'
import '@fontsource-variable/inter'
import 'vuetify/styles'
import '@/styles/main.css'
import { createVuetify, type ThemeDefinition } from 'vuetify'
// Icons are SVG paths from @mdi/js (e.g. :icon="mdiClose"), so the app ships only the
// icons it imports, not the whole 400 KB icon font. The aliases are Vuetify's own icons
// (checkboxes, close, dropdown arrows), also SVG.
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'
import { startTheme } from '@/lib/settings'

// "Moonlit village". Rules: danger (red) means ONLY "you lead the vote";
// warning (amber) means "dusk is close" or "one vote from trouble".
const dark: ThemeDefinition = {
  dark: true,
  colors: {
    background: '#0a0f1f', // night ink
    surface: '#121a30',
    'surface-bright': '#1b2442',
    'surface-variant': '#26304f',
    // Cards (the .glass style): two shades above surface, so they stand out from the
    // night-ink background.
    card: '#26304f',
    // Text on surface-variant (snackbars, tooltips). Without it Vuetify uses its own
    // default, which was unreadable on our colors.
    'on-surface-variant': '#e7eaf4',
    'on-surface': '#e7eaf4', // moon silver
    'on-background': '#e7eaf4',
    primary: '#c9d3ff', // moonlight
    'on-primary': '#0a0f1f',
    'pill-on': '#2b3666', // fill of a filter pill that is on
    secondary: '#8a93b5',
    danger: '#ff5a5f',
    error: '#ff5a5f',
    warning: '#ffb547',
    success: '#6fdc9c',
  },
}

const light: ThemeDefinition = {
  dark: false,
  colors: {
    background: '#f4f1ea', // parchment
    surface: '#ffffff',
    'surface-bright': '#ffffff',
    'surface-variant': '#e7e2d6',
    card: '#ffffff', // cards (the .glass style)
    'on-surface-variant': '#1a1f33',
    'on-surface': '#1a1f33',
    'on-background': '#1a1f33',
    primary: '#27345e',
    'on-primary': '#ffffff',
    'pill-on': '#dfe5f8', // fill of a filter pill that is on
    secondary: '#5f6787',
    danger: '#c62828',
    error: '#c62828',
    warning: '#b45f00',
    success: '#2e7d4f',
  },
}

/**
 * This page's nonce (the server fills it into index.html, server/src/web/page.ts):
 * Vuetify marks its theme <style> tag with it, so the Content Security Policy
 * allows it without allowing inline styles. The development server leaves the
 * placeholder (no CSP there).
 */
function cspNonce(): string | undefined {
  const value = document.querySelector('meta[name="csp-nonce"]')?.getAttribute('content') ?? ''
  return value && value !== '__CSP_NONCE__' ? value : undefined
}

/** Vuetify for the app: the moonlit dark and light themes, the fonts, and the page's CSP nonce. */
export default createVuetify({
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: { mdi },
  },
  theme: {
    // 'system' follows the phone's light/dark setting; Settings can pick one instead.
    defaultTheme: startTheme,
    themes: { light, dark },
    cspNonce: cspNonce(),
  },
  defaults: {
    VCard: { rounded: 'xl', flat: true },
    VChip: { rounded: 'pill', size: 'small' },
    // Chat composer: a rounded, borderless filled box that grows to 5 lines.
    VTextarea: {
      variant: 'solo-filled',
      flat: true,
      rounded: 'xl',
      density: 'compact',
      rows: 1,
      maxRows: 5,
      autoGrow: true,
      hideDetails: true,
    },
  },
})
