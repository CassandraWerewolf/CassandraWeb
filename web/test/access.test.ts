// What a page needs (src/auth/access.ts), for every level.
import { describe, expect, it } from 'vitest'
import { pageAccess, type PageNeeds } from '@/auth/access'

describe('pageAccess', () => {
  // level: 0 logged out, 1 Admin, 2 Staff, 3 Player
  it.each<[string, PageNeeds, [string, string, string, string]]>([
    ['a public page', {}, ['ok', 'ok', 'ok', 'ok']],
    ['login: true', { login: true }, ['login', 'ok', 'ok', 'ok']],
    ['maxLevel 2 (staff and admins)', { maxLevel: 2 }, ['login', 'ok', 'ok', 'denied']],
    ['maxLevel 1 (admins)', { maxLevel: 1 }, ['login', 'ok', 'denied', 'denied']],
    ['maxLevel 3', { maxLevel: 3 }, ['login', 'ok', 'ok', 'ok']],
    ['both', { login: true, maxLevel: 2 }, ['login', 'ok', 'ok', 'denied']],
  ])('%s', (_label, needs, want) => {
    expect([0, 1, 2, 3].map((level) => pageAccess(needs, level))).toEqual(want)
  })
})
