import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const migrations = 'apps/api/drizzle'
const base = process.env.BASE_REF || 'origin/main'

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf-8',
    // Sem terminal, o drizzle-kit falha em vez de perguntar se houve renomeação.
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  })
  if (result.status !== 0) {
    fail(
      `${command} ${args.join(' ')} falhou`,
      `${result.stdout ?? ''}${result.stderr ?? result.error}`,
    )
  }
  return result.stdout.trim()
}

function fail(message, details) {
  console.error(`${message}\n${details}`)
  process.exit(1)
}

/** O banco de quem já instalou não reaplica uma migração alterada. */
function checkPublishedMigrationsAreUntouched() {
  const changed = run('git', [
    'diff',
    '--name-status',
    '--no-renames',
    '--diff-filter=a',
    `${base}...HEAD`,
    '--',
    `${migrations}/*.sql`,
  ])
  if (changed) {
    fail(
      'Migração já publicada não pode mudar nem sumir. Crie uma nova:',
      changed,
    )
  }
}

/** O schema.ts e as migrações precisam descrever o mesmo banco. */
function checkSchemaHasMigration() {
  const status = () => run('git', ['status', '--porcelain', '--', migrations])
  const before = status()
  const output = run('pnpm', [
    '--filter',
    '@ninbi/api',
    'exec',
    'drizzle-kit',
    'generate',
  ])
  const after = status()
  if (after !== before) {
    fail('schema.ts mudou sem migração. O drizzle-kit gerou agora:', after)
  }
  if (!output.includes('No schema changes')) {
    fail('O drizzle-kit não confirmou que o schema está em dia:', output)
  }
}

checkPublishedMigrationsAreUntouched()
checkSchemaHasMigration()
console.log('Migrações em dia.')
