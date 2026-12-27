// A Markdown file imported by a page: its HTML, made when the site is built
// (markdown.ts at the web/ root).
declare module '*.md' {
  /** The file's page HTML. */
  const html: string
  export default html
}
