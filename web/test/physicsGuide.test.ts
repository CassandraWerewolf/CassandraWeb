// The physics Help page (/help/physics): docs/guides/physics.md made into HTML at build
// time (markdown.ts). The page shows the guide's headings and tables, and its links to
// other repo files open on GitHub.
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { markdownHtml } from '../markdown'
import PhysicsGuidePage from '@/views/PhysicsGuidePage.vue'

describe('the physics guide page', () => {
  it('shows the guide from docs/guides/physics.md', () => {
    const w = mount(PhysicsGuidePage)
    expect(w.find('h1').text()).toBe('Physics: a guide for moderators')
    expect(w.findAll('h2').map((h) => h.text())).toContain('Building the world')
    expect(w.findAll('table').length).toBeGreaterThan(0)
    expect(w.find('a[href$="docs/prompts/player-physics-setup.md"]').attributes('href')).toBe(
      'https://github.com/CassandraWerewolf/CassandraWeb/blob/main/docs/prompts/player-physics-setup.md',
    )
  })

  it('points relative links at GitHub, and leaves the others alone', () => {
    const file = `${process.cwd()}/../docs/guides/x.md`
    const html = markdownHtml('[a](../dev/api.md) [b](https://example.com/) [c](#top) [d](/help/moderators)', file)
    expect(html).toContain('href="https://github.com/CassandraWerewolf/CassandraWeb/blob/main/docs/dev/api.md"')
    expect(html).toContain('href="https://example.com/"')
    expect(html).toContain('href="#top"')
    expect(html).toContain('href="/help/moderators"')
  })
})
