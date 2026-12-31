import { createBrowserRouter, type RouteObject } from 'react-router'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequirePasswordChanged,
  RequirePermission,
} from '@/features/auth/guards'
import { InitialPasswordPage } from '@/features/auth/InitialPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { SignupPage } from '@/features/auth/SignupPage'
import { SignupPasswordPage } from '@/features/auth/SignupPasswordPage'
import { SchemaPage } from '@/features/connections/SchemaPage'
import { DashboardPage } from '@/features/dashboards/DashboardPage'
import { HomePage } from '@/features/home/HomePage'
import { InvitationPage } from '@/features/invitations/InvitationPage'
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
    element: <RedirectIfAuthenticated />,
    children: [
      { path: '/entrar', element: <LoginPage /> },
      { path: '/cadastro', element: <SignupPage /> },
    ],
  },
  // Links recebidos por e-mail: abrem com ou sem sessão, que pode ser de outra conta.
  { path: '/cadastro/senha', element: <SignupPasswordPage /> },
  { path: '/esqueci-senha', element: <ForgotPasswordPage /> },
  { path: '/nova-senha', element: <ResetPasswordPage /> },
  { path: '/convite', element: <InvitationPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/definir-senha', element: <InitialPasswordPage /> },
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
]

export function createAppRouter() {
  return createBrowserRouter(appRoutes)
}
