import { useLocation, useSearchParams } from 'react-router'

/** `voltar` só vale quando é um caminho do próprio app; qualquer outra coisa vira `/`. */
export function safeRedirectTarget(voltar: string | null | undefined): string {
  if (!voltar) return '/'
  if (!voltar.startsWith('/') || voltar.startsWith('//')) return '/'
  if (voltar.startsWith('/\\')) return '/'
  return voltar
}

export function loginPathFor(pathWithSearch: string): string {
  return pathWithSearch === '/'
    ? '/entrar'
    : `/entrar?voltar=${encodeURIComponent(pathWithSearch)}`
}

/**
 * Estado de navegação que leva ao login e volta depois. Serve aos endereços com token de convite,
 * que em `?voltar=` chegariam ao servidor ao recarregar a página.
 */
export function returnTo(path: string): { voltar: string } {
  return { voltar: path }
}

/** Para onde ir depois de entrar. */
export function useRedirectTarget(): string {
  const [params] = useSearchParams()
  const state = useLocation().state as { voltar?: unknown } | null
  const voltar = state?.voltar
  return safeRedirectTarget(
    typeof voltar === 'string' ? voltar : params.get('voltar'),
  )
}
