import { MESSAGES, shortNameSchema } from '@ninbi/contracts'
import { Check, X } from 'lucide-react'
import {
  type FocusEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react'

/** Botão de 32 × 32 px dentro da aba ativa. */
export const TAB_ACTION_CLASS =
  'grid size-8 shrink-0 place-items-center rounded-[6px] outline-none hover:bg-foreground/15 focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4'

/** Diz se o botão do mouse está apertado; no toque, o navegador emula os mesmos eventos. */
function useMousePressed() {
  const pressed = useRef(false)
  useEffect(() => {
    const press = () => {
      pressed.current = true
    }
    const release = () => {
      pressed.current = false
    }
    window.addEventListener('mousedown', press, true)
    window.addEventListener('mouseup', release, true)
    window.addEventListener('dragend', release, true)
    return () => {
      window.removeEventListener('mousedown', press, true)
      window.removeEventListener('mouseup', release, true)
      window.removeEventListener('dragend', release, true)
    }
  }, [])
  return pressed
}

/** Chama `then` depois que o clique em andamento terminar. */
function afterClick(then: () => void) {
  const released = new AbortController()
  const finish = () => {
    released.abort()
    // O `click` vem logo depois do `mouseup`, antes de qualquer temporizador.
    setTimeout(then)
  }
  window.addEventListener('mouseup', finish, { signal: released.signal })
  window.addEventListener('dragend', finish, { signal: released.signal })
}

/**
 * O nome da aba editado no lugar: Enter ou "Confirmar nome" grava, Esc ou "Cancelar"
 * desiste, e tirar o foco grava o nome válido ou volta ao anterior (ABA-07 a ABA-09).
 */
export function TabNameEditor({
  initialName,
  onError,
  onRename,
  onClose,
}: {
  initialName: string
  onError: (message: string | null) => void
  onRename: (name: string) => void
  /** `refocus` é falso quando o foco já foi para outro lugar. */
  onClose: (refocus: boolean) => void
}) {
  const [name, setName] = useState(initialName)
  const [invalid, setInvalid] = useState(false)
  const mousePressed = useMousePressed()
  // Ao sair do DOM o campo ainda pode perder o foco: só a primeira decisão vale.
  const done = useRef(false)

  function confirm() {
    const parsed = shortNameSchema.safeParse(name)
    if (!parsed.success) {
      setInvalid(true)
      onError(parsed.error.issues[0]?.message ?? MESSAGES.nameRequired)
      return
    }
    done.current = true
    onRename(parsed.data)
    onClose(true)
  }

  function cancel() {
    done.current = true
    onClose(true)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') confirm()
    if (event.key === 'Escape') cancel()
  }

  function onBlur(event: FocusEvent) {
    // Entre o campo, "Confirmar nome" e "Cancelar" o foco ainda não saiu do editor.
    if (event.currentTarget.contains(event.relatedTarget)) return
    if (done.current) return
    done.current = true
    const parsed = shortNameSchema.safeParse(name)
    // Grava já: o clique em andamento pode ser em "Salvar".
    if (parsed.success) onRename(parsed.data)
    // Fechar encolhe a barra e tiraria o alvo de baixo do cursor antes de o clique chegar nele.
    if (mousePressed.current) afterClick(() => onClose(false))
    else onClose(false)
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: um fieldset traria estilo e papel de formulário para dentro da aba
    <div
      role="group"
      aria-label={MESSAGES.tabNameLabel}
      onBlur={onBlur}
      className="contents"
    >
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
        className="mx-1.5 h-8 w-40 rounded-[6px] border border-input bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
      />
      <button
        type="button"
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
        aria-label="Cancelar"
        title="Cancelar"
        className={TAB_ACTION_CLASS}
        onMouseDown={(event) => event.preventDefault()}
        onClick={cancel}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  )
}
