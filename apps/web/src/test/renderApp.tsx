import type {
  InvitationDto,
  OrganizationDto,
  Role,
  SessionUserDto,
  UserDto,
} from '@ninbi/contracts'
import { skipToken, useQuery } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http, type RequestHandler } from 'msw'
import {
  createMemoryRouter,
  Outlet,
  type RouteObject,
  RouterProvider,
} from 'react-router'
import { AppProviders } from '@/app/providers'
import { appRoutes } from '@/app/router'
import { SESSION_QUERY_KEY } from '@/features/auth/useSession'
import { OrganizationContext } from '@/features/organizations/organization-context'
import { createQueryClient, useAppQueryClient } from '@/lib/query-client'
import { server } from './server'

/** A organização em que os testes abrem o app; a página inicial dela é `HOME`. */
export function makeOrganization(
  overrides: Partial<OrganizationDto> = {},
): OrganizationDto {
  return {
    id: 'org-aurora',
    name: 'Loja Aurora',
    slug: 'loja-aurora',
    role: 'ADMIN',
    ...overrides,
  }
}

export const HOME = '/o/loja-aurora'

/** Ana, na organização de teste com `role` (Admin por padrão). */
export function makeUser({
  role = 'ADMIN',
  ...overrides
}: Partial<SessionUserDto> & { role?: Role } = {}): SessionUserDto {
  return {
    id: 'user-ana',
    name: 'Ana Souza',
    email: 'ana@x.com',
    mustChangePassword: false,
    organizations: [makeOrganization({ role })],
    canCreateOrganizations: true,
    ...overrides,
  }
}

/** `GET /api/auth/me` com sessão aberta para o usuário dado. */
export function sessionHandler(user: SessionUserDto): RequestHandler {
  return http.get('/api/auth/me', () => HttpResponse.json(user))
}

/** `GET /api/auth/me` sem sessão. */
export function noSessionHandler(): RequestHandler {
  return http.get('/api/auth/me', () =>
    HttpResponse.json(
      { code: 'UNAUTHENTICATED', message: 'Sessão expirada. Entre novamente.' },
      { status: 401 },
    ),
  )
}

/** Uma linha da lista de usuários (Ana Souza, ativa, por padrão). */
export function makeUserRow(overrides: Partial<UserDto> = {}): UserDto {
  return {
    id: 'u-1',
    name: 'Ana Souza',
    email: 'ana@x.com',
    role: 'ADMIN',
    status: 'ACTIVE',
    mustChangePassword: false,
    ...overrides,
  }
}

/** `GET /api/invitations` com a lista dada. */
export function invitationsHandler(
  invitations: InvitationDto[] = [],
): RequestHandler {
  return http.get('/api/invitations', () => HttpResponse.json(invitations))
}

/** `GET /api/users` com a lista dada. */
export function usersHandler(users: UserDto[] = []): RequestHandler {
  return http.get('/api/users', () => HttpResponse.json(users))
}

/**
 * Põe a peça isolada dentro da organização da sessão, como `OrganizationScope` faria. Só observa
 * o cache: quem precisa da sessão é a peça, e é ela que a pede.
 */
export function InFirstOrganization() {
  const { data: user } = useQuery<SessionUserDto | null>(
    { queryKey: SESSION_QUERY_KEY, queryFn: skipToken },
    useAppQueryClient(),
  )
  return (
    <OrganizationContext value={user?.organizations[0] ?? null}>
      <Outlet />
    </OrganizationContext>
  )
}

export interface RenderAppOptions {
  /** Handlers do MSW desta renderização (somados aos do teste). */
  handlers?: RequestHandler[]
  /** Rotas no lugar de `appRoutes`, para testar uma peça isolada. */
  routes?: RouteObject[]
}

/**
 * Renderiza o app inteiro (providers, roteador em memória e MSW) em `path`.
 * Devolve `router` (para conferir `router.state.location`), `queryClient` e
 * `user` (user-event) além do resultado do Testing Library.
 */
export function renderApp(path = '/', options: RenderAppOptions = {}) {
  server.use(...(options.handlers ?? []))
  const queryClient = createQueryClient()
  const routes = options.routes && [
    { element: <InFirstOrganization />, children: options.routes },
  ]
  const router = createMemoryRouter(routes ?? appRoutes, {
    initialEntries: [path],
  })
  const user = userEvent.setup()
  const result = render(
    <AppProviders client={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  )
  return { ...result, router, queryClient, user }
}
