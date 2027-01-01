import type { PlatformOrganizationDto } from '@ninbi/contracts'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useSetSuspended } from './api'

export function SuspendDialog({
  organization: { id, name },
  onClose,
}: {
  organization: PlatformOrganizationDto
  onClose: () => void
}) {
  const setSuspended = useSetSuspended(id)
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Suspender {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Os membros deixam de entrar, e as consultas, a IA e os aplicativos
            param. Nada é apagado, e reativar devolve tudo como estava.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {setSuspended.error && (
          <p role="alert" className="text-destructive text-sm">
            {setSuspended.error.message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={setSuspended.isPending}
            onClick={(event) => {
              // o diálogo só fecha quando a chamada dá certo
              event.preventDefault()
              setSuspended.mutate(true, { onSuccess: onClose })
            }}
          >
            Suspender
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
