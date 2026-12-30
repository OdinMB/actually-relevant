/**
 * What the export's login may read (`.context/database-migrations.md`, "Export from the live
 * database"). Two checks, both in the export's snapshot before any row is read:
 *
 * - every exported table the database has must be readable, or the export refuses: a login without
 *   SELECT on a table would otherwise see it as missing (`information_schema` lists only the columns a
 *   login may use), and the copy would leave the table out without a word;
 * - for the live export, the login must read nothing else: no table of the schema outside the copy
 *   but the migration history. So even a bug in the export cannot reach the users, subscribers or
 *   newsletters on the live database, and the admin's address is refused.
 *
 * `readerSql` prints the statements that give a login exactly that access.
 */
import type { SelectDb } from '../eval/readOnlyDb.js'
import { EXPORTED_TABLES } from './tables.js'

/** Prisma's migration history: the export reads its newest entry for the copy's header. */
export const MIGRATIONS_TABLE = '_prisma_migrations'

/** The login the live export reads through. */
export const READER_LOGIN = 'eval_reader'

export interface LoginAccess {
  /** Exported tables the database has but the login cannot read. */
  unreadable: string[]
  /** Tables of the schema outside the copy that the login can read. */
  beyondCopy: string[]
}

/** What the session's login can read in the current schema, against the copy's tables. */
export async function loginAccess(db: SelectDb): Promise<LoginAccess> {
  const allowed = [...EXPORTED_TABLES.map(t => t.table), MIGRATIONS_TABLE]
  const rows = await db.$queryRaw<{ name: string; readable: boolean }[]>`
    SELECT c.relname::text AS name, has_table_privilege(c.oid, 'SELECT') AS readable
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema() AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
    ORDER BY 1`
  const copy = new Set(allowed)
  return {
    unreadable: rows.filter(r => copy.has(r.name) && !r.readable).map(r => r.name),
    beyondCopy: rows.filter(r => !copy.has(r.name) && r.readable).map(r => r.name),
  }
}

/** Throws, naming tables only, when the login's access does not fit the export. `narrow`: the live export's rule. */
export function checkLoginAccess(access: LoginAccess, narrow: boolean): void {
  if (access.unreadable.length > 0) {
    throw new Error(
      `this login cannot read ${access.unreadable.join(', ')}; nothing was written. Grant it again: npm run db:export:eval --prefix server -- --reader-sql`,
    )
  }
  if (narrow && access.beyondCopy.length > 0) {
    throw new Error(
      `the live export reads only through a login limited to the copy's tables, and this one can also read ${access.beyondCopy.join(', ')}; nothing was written. Use the ${READER_LOGIN} login (npm run db:export:eval --prefix server -- --reader-sql)`,
    )
  }
}

/**
 * The SQL the owner runs once as the live database's admin, in psql, to make the reader login, and
 * again after a migration adds an exported table. It takes back every other table's access first,
 * so a table the copy no longer holds is closed too. The password is set by `\password`, typed at
 * psql's hidden prompt, and only on the first run.
 */
export function readerSql(): string {
  return [
    `-- The read-only login for the eval copy's live export. Run as the database's admin, in one go.`,
    ...readerStatements(),
    `-- Only the first time, as the last line on its own: \\password ${READER_LOGIN}`,
  ].join('\n')
}

/** `readerSql`'s statements, one per entry. */
export function readerStatements(): string[] {
  const tables = [...EXPORTED_TABLES.map(t => t.table), MIGRATIONS_TABLE].map(t => `"${t}"`).join(', ')
  return [
    `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${READER_LOGIN}') THEN CREATE ROLE ${READER_LOGIN} LOGIN CONNECTION LIMIT 3; END IF; END $$;`,
    `ALTER ROLE ${READER_LOGIN} SET default_transaction_read_only = on;`,
    `DO $$ BEGIN EXECUTE format('GRANT CONNECT ON DATABASE %I TO ${READER_LOGIN}', current_database()); END $$;`,
    `GRANT USAGE ON SCHEMA public TO ${READER_LOGIN};`,
    `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${READER_LOGIN};`,
    `GRANT SELECT ON ${tables} TO ${READER_LOGIN};`,
  ]
}
