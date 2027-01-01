import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it } from 'vitest'
import { ACCOUNT_CONFIG } from '../src/accounts/account-config'
import { CryptoService } from '../src/crypto/crypto.service'
import { organizations, users } from '../src/database/schema'
import { OrganizationLifecycleService } from '../src/organizations/organization-lifecycle.service'
import { DAY } from '../test/accounts/support'
import { TEST_ACCOUNTS } from '../test/harness'
import { seedOrganization } from '../test/support/organization-seed'
import { signInAs } from '../test/support/sign-in'
import { createIntApp } from './harness'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

describe('painel do operador no PostgreSQL real', () => {
  it('CONF-03 a exclusão apaga uma organização com um recurso de cada tipo, e só ela', async () => {
    const test = await createIntApp()
    close = test.close
    const crypto = test.app.get(CryptoService)
    const gone = await seedOrganization(test.db, crypto, 'vai')
    const kept = await seedOrganization(test.db, crypto, 'fica')
    await test.db
      .update(organizations)
      .set({ deleteAfter: new Date(Date.now() - DAY) })
      .where(eq(organizations.id, gone.organizationId))
    await test.app.get(OrganizationLifecycleService).purge()
    const slugs = (await test.db.select().from(organizations)).map(
      (row) => row.slug,
    )
    expect(slugs).toContain('fica')
    expect(slugs).not.toContain('vai')
    const [person] = await test.db
      .select()
      .from(users)
      .where(eq(users.id, gone.admin.id))
    expect(person).toBeDefined()
    expect(kept.ids.dashboard).toBeDefined()
  })

  it('PLAT-04 o mesmo endereço pedido várias vezes ao mesmo tempo cria uma organização só', async () => {
    const test = await createIntApp({
      overrides: [
        {
          provide: ACCOUNT_CONFIG,
          useValue: { ...TEST_ACCOUNTS, platformAdmins: ['dono@x.com'] },
        },
      ],
    })
    close = test.close
    const { agent } = await signInAs(test.app, test.db, 'VIEWER', 'dono@x.com')
    const results = await Promise.all(
      [1, 2, 3, 4].map((n) =>
        agent.post('/api/platform/organizations').send({
          name: `Tenant ${n}`,
          slug: 'disputado',
          adminEmail: `a${n}@x.com`,
        }),
      ),
    )
    expect(results.map((item) => item.status).sort()).toEqual([
      201, 409, 409, 409,
    ])
  })
})
