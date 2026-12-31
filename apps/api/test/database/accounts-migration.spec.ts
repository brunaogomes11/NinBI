import { afterEach, describe, expect, it } from 'vitest'
import { invitations, memberships, users } from '../../src/database/schema'
import { createDbBefore } from './legacy-db'

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

describe('migração das contas', () => {
  it('MIG-04 cadastro pendente vira convite vencido; senha provisória e contas ativas ficam', async () => {
    const { db, client, migrateAll } = await createDbBefore(
      '0015_conta_convites',
    )
    close = () => client.close()
    await client.exec(`
insert into organizations (id, name, slug) values ('${id(100)}', 'Org', 'org'), ('${id(101)}', 'Dois', 'dois');
insert into users (id, name, email, password_hash, must_change_password) values
  ('${id(1)}', 'Ana', 'ana@x.com', 'h1', false),
  ('${id(2)}', 'Bia', 'bia@x.com', 'h2', true),
  ('${id(3)}', 'Caio', 'caio@x.com', '', false),
  ('${id(4)}', 'Davi', 'davi@x.com', 'h4', false);
insert into memberships (organization_id, user_id, role, status) values
  ('${id(100)}', '${id(1)}', 'ADMIN', 'ACTIVE'),
  ('${id(100)}', '${id(2)}', 'EDITOR', 'DISABLED'),
  ('${id(100)}', '${id(3)}', 'VIEWER', 'PENDING'),
  ('${id(100)}', '${id(4)}', 'VIEWER', 'PENDING'),
  ('${id(101)}', '${id(4)}', 'ADMIN', 'ACTIVE');
`)
    await migrateAll()

    const accounts = await db.select().from(users).orderBy(users.id)
    expect(
      accounts.map((user) => [user.email, user.mustChangePassword]),
    ).toEqual([
      ['ana@x.com', false],
      ['bia@x.com', true],
      ['davi@x.com', false],
    ])
    const members = await db.select().from(memberships)
    expect(members.map((row) => [row.userId, row.status]).sort()).toEqual([
      [id(1), 'ACTIVE'],
      [id(2), 'DISABLED'],
      [id(4), 'ACTIVE'],
    ])
    const invited = await db.select().from(invitations)
    expect(invited.map((row) => row.email).sort()).toEqual([
      'caio@x.com',
      'davi@x.com',
    ])
    for (const row of invited) {
      expect(row).toMatchObject({ organizationId: id(100), role: 'VIEWER' })
      expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000)
    }
  })
})
