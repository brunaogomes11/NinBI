import { useState } from 'react'
import { useMediaQuery } from '@/lib/useMediaQuery'

/** Não confundir com `ninbi-sidebar-collapsed`, que guarda os grupos fechados. */
export const RAIL_STORAGE_KEY = 'ninbi-sidebar-rail'

function readRail(): boolean {
  try {
    return localStorage.getItem(RAIL_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** Menu recolhido só com ícones, lembrado no navegador; no celular ele não existe (MENU-16, MENU-24). */
export function useSidebarRail() {
  const [stored, setStored] = useState(readRail)
  const phone = useMediaQuery('(max-width: 767px)')

  function toggle() {
    const next = !stored
    setStored(next)
    try {
      localStorage.setItem(RAIL_STORAGE_KEY, next ? '1' : '0')
    } catch {
      // sem armazenamento: o menu só não lembra o estado
    }
  }

  return { rail: stored && !phone, canToggle: !phone, toggle }
}
