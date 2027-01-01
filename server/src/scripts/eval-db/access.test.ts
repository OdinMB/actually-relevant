import { describe, expect, it } from 'vitest'
import { MIGRATIONS_TABLE, READER_LOGIN, checkLoginAccess, readerSql } from './access.js'
import { EXCLUDED_TABLES, EXPORTED_TABLES } from './tables.js'

describe('checkLoginAccess', () => {
  it('refuses a login that cannot read an exported table, also outside the live export', () => {
    expect(() => checkLoginAccess({ unreadable: ['pool_facts'], beyondCopy: [] }, false)).toThrow(/cannot read pool_facts/)
  })

  it('refuses, for the live export only, a login that can read a table outside the copy', () => {
    const wide = { unreadable: [], beyondCopy: ['users', 'newsletter_sends'] }
    expect(() => checkLoginAccess(wide, true)).toThrow(/can also read users, newsletter_sends/)
    expect(() => checkLoginAccess(wide, false)).not.toThrow()
  })

  it('lets a login limited to the copy through', () => {
    expect(() => checkLoginAccess({ unreadable: [], beyondCopy: [] }, true)).not.toThrow()
  })
})

describe('readerSql', () => {
  const sql = readerSql()
  const granted = /GRANT SELECT ON (.+) TO/
    .exec(sql)![1]!
    .split(', ')
    .map(t => t.replace(/"/g, ''))

  it('grants SELECT on the copy tables and the migration history, nothing left out', () => {
    expect(granted.sort()).toEqual([...EXPORTED_TABLES.map(t => t.table), MIGRATIONS_TABLE].sort())
    for (const table of Object.keys(EXCLUDED_TABLES)) expect(granted).not.toContain(table)
  })

  it('takes back every other table first and keeps the login read-only', () => {
    expect(sql.indexOf('REVOKE ALL ON ALL TABLES')).toBeLessThan(sql.indexOf('GRANT SELECT'))
    expect(sql).toContain(`ALTER ROLE ${READER_LOGIN} SET default_transaction_read_only = on`)
    expect(sql).not.toMatch(/PASSWORD '/i)
  })
})
