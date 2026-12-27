// Markdown pages: a Vite plugin that turns an imported .md file into its HTML
// when the site is built, so a guide kept in docs/ (docs/guides/physics.md) is
// also a Help page, from one copy. Development only: marked runs here, in the
// build; browsers get the finished HTML. The files are ours (reviewed like
// code), so their HTML is used as it is.
import { dirname, relative, resolve } from 'node:path'
import { Marked, type Token } from 'marked'
import type { Plugin } from 'vite'

/** The repo root, for working out where a .md file sits in the repo. */
const ROOT = resolve(import.meta.dirname, '..')

/** Where the repo's files are read on GitHub: a guide's links to other docs open there. */
const REPO_FILES = 'https://github.com/CassandraWerewolf/CassandraWeb/blob/main/'

/**
 * The page HTML of a Markdown file.
 *
 * @param text - the file's Markdown
 * @param file - the file's absolute path
 * @returns its HTML; links to other files of the repo point at them on GitHub
 */
export function markdownHtml(text: string, file: string): string {
  const folder = `${REPO_FILES}${relative(ROOT, dirname(file))}/`
  const marked = new Marked({
    gfm: true,
    async: false,
    walkTokens(token: Token) {
      if (token.type === 'link' && !/^([a-z]+:|#|\/)/i.test(token.href)) token.href = new URL(token.href, folder).href
    },
  })
  return marked.parse(text) as string
}

/**
 * The Vite plugin: `import html from '…/guide.md'` gives the page HTML.
 *
 * @returns the plugin
 */
export function markdownPages(): Plugin {
  return {
    name: 'cassandra-markdown-pages',
    transform(text, id) {
      if (!id.endsWith('.md')) return null
      return { code: `export default ${JSON.stringify(markdownHtml(text, id))}`, map: null }
    },
  }
}
