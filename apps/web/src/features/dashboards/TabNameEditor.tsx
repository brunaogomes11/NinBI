import { MESSAGES, shortNameSchema } from '@ninbi/contracts'
import { Check, X } from 'lucide-react'
import { type KeyboardEvent, useRef, useState } from 'react'

/** Botão de 32 × 32 px dentro da aba ativa. */
export const TAB_ACTION_CLASS =
  'grid size-8 shrink-0 place-items-center rounded-[6px] outline-none hover:bg-foreground/15 focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4'

/**
 * O nome da aba editado no lugar: Enter ou "Confirmar nome" grava, Esc ou "Cancelar"
 * desiste, e tirar o foco grava o nome válido ou volta ao anterior (ABA-07 a ABA-09).
 */
export function TabNameEditor({
  initialName,
  onError,
  onDone,
}: {
  initialName: string
  onError: (message: string | null) => void
  /** `name` nulo desiste; `refocus` é falso quando o foco já foi para outro lugar. */
  onDone: (name: string | null, refocus: boolean) => void
}) {
  const [name, setName] = useState(initialName)
  const [invalid, setInvalid] = useState(false)

  // Ao sair do DOM o campo ainda pode perder o foco: só a primeira decisão vale.
  const done = useRef(false)

  function finish(result: string | null, refocus: boolean) {
    if (done.current) return
    done.current = true
    onDone(result, refocus)
  }

  function confirm() {
    const parsed = shortNameSchema.safeParse(name)
    if (parsed.success) {
      finish(parsed.data, true)
      return
    }
    setInvalid(true)
    onError(parsed.error.issues[0]?.message ?? MESSAGES.nameRequired)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') confirm()
    if (event.key === 'Escape') finish(null, true)
  }

  return (
    <>
      <input
        // biome-ignore lint/a11y/noAutofocus: o campo só aparece quando o usuário pede para renomear
        autoFocus
        aria-label={MESSAGES.tabNameLabel}
        aria-invalid={invalid}
        autoComplete="off"
        value={name}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setName(event.target.value)
          setInvalid(false)
          onError(null)
        }}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          // O foco foi para "Confirmar nome" ou "Cancelar": quem decide é o botão.
          if (event.relatedTarget?.closest('[data-tab-name-action]')) return
          finish(shortNameSchema.safeParse(name).data ?? null, false)
        }}
        className="mx-1.5 h-8 w-40 rounded-[6px] border border-input bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
      />
      <button
        type="button"
        data-tab-name-action
        aria-label={MESSAGES.tabNameConfirm}
        title={MESSAGES.tabNameConfirm}
        className={TAB_ACTION_CLASS}
        onMouseDown={(event) => event.preventDefault()}
        onClick={confirm}
      >
        <Check aria-hidden="true" />
      </button>
      <button
        type="button"
        data-tab-name-action
        aria-label="Cancelar"
        title="Cancelar"
        className={TAB_ACTION_CLASS}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => finish(null, true)}
      >
        <X aria-hidden="true" />
      </button>
    </>
  )
}
