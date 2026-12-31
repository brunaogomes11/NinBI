import { createBrowserRouter, type RouteObject } from 'react-router'
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequirePasswordChanged,
  RequirePermission,
  RequireSetupDone,
  RequireSetupPending,
} from '@/features/auth/guards'
import { InitialPasswordPage } from '@/features/auth/InitialPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegistrationPage } from '@/features/auth/RegistrationPage'
import { SetupPage } from '@/features/auth/SetupPage'
import { SchemaPage } from '@/features/connections/SchemaPage'
import { DashboardPage } from '@/features/dashboards/DashboardPage'
import { HomePage } from '@/features/home/HomePage'
import { AuthorizePage } from '@/features/oauth/AuthorizePage'
import { OrganizationRedirect } from '@/features/organizations/OrganizationRedirect'
import { OrganizationScope } from '@/features/organizations/OrganizationScope'
import {
  SettingsIndexRedirect,
  SettingsPage,
} from '@/features/settings/SettingsPage'
import { AppShell } from '@/features/shell/AppShell'

/** As páginas de uma organização, abaixo de `/o/<organização>`. */
const PAGES: RouteObject[] = [
  { index: true, element: <HomePage /> },
  { path: 'dashboards/:dashboardId', element: <DashboardPage /> },
  { path: 'configuracoes', element: <SettingsIndexRedirect /> },
  { path: 'configuracoes/:aba', element: <SettingsPage /> },
  {
    element: <RequirePermission permission="connections.read" />,
    children: [
      {
        path: 'configuracoes/conexoes/:connectionId',
        element: <SchemaPage />,
      },
    ],
  },
]

export const appRoutes: RouteObject[] = [
  {
    path: '/primeiro-acesso',
    element: <RequireSetupPending />,
    children: [{ index: true, element: <SetupPage /> }],
  },
  {
    element: <RequireSetupDone />,
    children: [
      {
        element: <RedirectIfAuthenticated />,
        children: [
          { path: '/entrar', element: <LoginPage /> },
          { path: '/cadastro', element: <RegistrationPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            path: '/definir-senha',
            element: <InitialPasswordPage />,
          },
          {
            element: <RequirePasswordChanged />,
            children: [
              // Consentimento OAuth do servidor MCP: fora do shell, como o login.
              { path: '/oauth/autorizar', element: <AuthorizePage /> },
              {
                path: '/o/:organizationSlug',
                element: <OrganizationScope />,
                children: [{ element: <AppShell />, children: PAGES }],
              },
              // Endereços de antes da organização na URL.
              { path: '/', element: <OrganizationRedirect /> },
              {
                path: '/dashboards/:dashboardId',
                element: <OrganizationRedirect />,
              },
              { path: '/configuracoes/*', element: <OrganizationRedirect /> },
            ],
          },
        ],
      },
    ],
  },
]

export function createAppRouter() {
  return createBrowserRouter(appRoutes)
}
