/** Folga para o sufixo que desfaz a repetição, dentro dos 60 da coluna. */
export const SLUG_MAX = 50
const FALLBACK = 'organizacao'

/** `Café & Cia.` vira `cafe-cia`; um nome sem letra latina nem número vira `organizacao`. */
export function slugOf(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, SLUG_MAX)
    .replace(/-$/, '')
  return slug || FALLBACK
}
