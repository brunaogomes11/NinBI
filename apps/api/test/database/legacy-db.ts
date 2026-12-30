import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { MIGRATIONS_FOLDER } from '../../src/database/migrate'
import * as schema from '../../src/database/schema'

/**
 * Banco PGlite só com as migrações anteriores à `tag`. `migrateAll` aplica dela em diante e
 * devolve o mesmo banco, para provar o que acontece com linhas que já existiam.
 */
export async function createDbBefore(tag: string) {
  const folder = mkdtempSync(join(tmpdir(), 'ninbi-migrations-'))
  cpSync(MIGRATIONS_FOLDER, folder, { recursive: true })
  const journalPath = join(folder, 'meta', '_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
    entries: { tag: string }[]
  }
  // Tudo a partir da `tag` fica de fora: o migrador do drizzle ignora uma migração mais antiga
  // que a última já aplicada.
  const index = journal.entries.findIndex((entry) => entry.tag === tag)
  if (index < 0) throw new Error(`migração ${tag} não encontrada`)
  journal.entries = journal.entries.slice(0, index)
  writeFileSync(journalPath, JSON.stringify(journal))

  const client = new PGlite()
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: folder })
  return {
    db,
    client,
    migrateAll: () => migrate(db, { migrationsFolder: MIGRATIONS_FOLDER }),
  }
}

/** Banco de antes das fontes SQL. */
export async function createDbBeforeFontesSql() {
  const { db, client, migrateAll } = await createDbBefore('0006_fontes_sql')
  return { db, client, applyFontesSql: migrateAll }
}
