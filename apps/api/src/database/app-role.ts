import { APP_ROLE } from './tenant-context'

/** O que o papel restrito pode fazer. Login, sessões e tokens ficam fora: só `SYSTEM_DB` os lê. */
const ORGANIZATION_TABLES = [
  'assistant_messages',
  'connection_schemas',
  'connections',
  'dashboard_shares',
  'dashboard_tabs',
  'dashboards',
  'invitations',
  'llm_settings',
  'mcp_connections',
  'memberships',
  'oauth_grants',
  'schema_example_opt_outs',
  'sidebar_layouts',
  'team_members',
  'teams',
  'widgets',
]

export const ROLE_NOT_ALLOWED =
  'O usuário do banco em DATABASE_URL não pode criar o papel ninbi_app, que isola as organizações. Dê a ele a permissão CREATEROLE, ou crie o papel com um administrador: CREATE ROLE ninbi_app NOLOGIN; GRANT ninbi_app TO <usuário>;'

/**
 * Cria o papel restrito, se faltar. Fica fora das migrações porque papéis são do servidor, não
 * do banco: um backup restaurado em outro servidor chega sem ele.
 */
export const CREATE_APP_ROLE = `DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
    CREATE ROLE ${APP_ROLE} NOLOGIN;
  END IF;
  -- Quem cria o papel nem sempre pode assumi-lo (PostgreSQL 16 em diante): testa e concede.
  BEGIN
    SET LOCAL ROLE ${APP_ROLE};
    RESET ROLE;
  EXCEPTION WHEN insufficient_privilege THEN
    GRANT ${APP_ROLE} TO CURRENT_USER;
  END;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE EXCEPTION '${ROLE_NOT_ALLOWED}';
END $$`

/** Permissões do papel; repetidas a cada partida para valer também em tabelas novas. */
export const GRANT_APP_ROLE = [
  `GRANT USAGE ON SCHEMA public TO ${APP_ROLE}`,
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ${ORGANIZATION_TABLES.join(', ')} TO ${APP_ROLE}`,
  // Nome, e-mail e senha são da pessoa: nenhuma organização os muda (MEMB-06).
  `REVOKE INSERT, UPDATE ON users FROM ${APP_ROLE}`,
  `GRANT SELECT ON users, organizations, oauth_clients TO ${APP_ROLE}`,
]
