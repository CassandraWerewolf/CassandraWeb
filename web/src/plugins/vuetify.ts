import 'vuetify/styles'
import '@/styles/classic.css'
import { createVuetify, type ThemeDefinition } from 'vuetify'
// Icons are SVG paths from @mdi/js (e.g. :icon="mdiClose"), so the site ships only the
// icons it imports, not the whole icon font.
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'

// "Classic": the old site's colours, from werewolf/assets/css (bgg.css, base.css,
// menu.css). Lavender page and menu, white content, #D1D1E1 table headers with an
// #8888FF border, #F5F5FF cells, and plain blue links.
const classic: ThemeDefinition = {
  dark: false,
  colors: {
    background: '#F5F5FF',
    surface: '#FFFFFF',
    'surface-variant': '#D1D1E1',
    'on-surface-variant': '#000000',
    primary: '#0000FF', // link blue
    secondary: '#000088', // visited-link navy
    'table-head': '#D1D1E1',
    'table-cell': '#F5F5FF',
    announcement: '#1F2547',
    error: '#CC0000',
  },
  variables: {
    // Table and card borders: the old forum tables' #8888FF, fully opaque.
    'border-color': '#8888FF',
    'border-opacity': 1,
  },
}

/**
 * This page's nonce (server/src/web/page.ts fills it into index.html): Vuetify marks
 * its theme <style> tag with it, so the Content Security Policy allows it without
 * allowing inline styles. The development server leaves the placeholder (no CSP there).
 */
function cspNonce(): string | undefined {
  const value = document.querySelector('meta[name="csp-nonce"]')?.getAttribute('content') ?? ''
  return value && value !== '__CSP_NONCE__' ? value : undefined
}

export default createVuetify({
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  theme: { defaultTheme: 'classic', themes: { classic }, cspNonce: cspNonce() },
  defaults: {
    // Every table looks like the old forum tables: compact, all grid lines, every row
    // on one page (the front page lists are short).
    VDataTable: {
      density: 'compact',
      gridlines: 'all',
      hideDefaultFooter: true,
      itemsPerPage: -1,
      multiSort: true,
      class: 'classic-table',
    },
    VTable: { density: 'compact', gridlines: 'all', class: 'classic-table' },
    VBtn: { variant: 'text', rounded: 0 },
    VCard: { flat: true, rounded: 0 },
    VChip: { size: 'small', rounded: 0 },
  },
})
