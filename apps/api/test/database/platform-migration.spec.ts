import { RESERVED_SLUGS } from '@ninbi/contracts'
import { expect, it } from 'vitest'
import { organizations } from '../../src/database/schema'
import { createDbBefore } from './legacy-db'

it('SUB-06 a migração tira os endereços reservados de quem já os tinha', async () => {
  const { db, client, migrateAll } = await createDbBefore('0016_plataforma')
  for (const slug of [...RESERVED_SLUGS, 'acme']) {
    await client.exec(
      `insert into organizations (name, slug) values ('${slug}', '${slug}')`,
    )
  }
  await migrateAll()
  for (const { name, slug } of await db.select().from(organizations)) {
    if (name === 'acme') expect(slug).toBe('acme')
    else if (RESERVED_SLUGS.includes(name)) {
      expect(slug).toMatch(new RegExp(`^${name}-\\d{4,6}$`))
    }
  }
  await client.close()
})
