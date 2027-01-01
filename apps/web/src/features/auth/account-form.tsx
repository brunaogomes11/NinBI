import type { HTMLInputAutoCompleteAttribute, ReactNode } from 'react'
import {
  type FieldValues,
  type Path,
  type UseFormReturn,
  useFormContext,
} from 'react-hook-form'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError } from '@/lib/api'

/** Põe o erro da API no campo que ela apontou ou, sem campo, no fim do formulário. */
export function showFormError<T extends FieldValues>(
  form: UseFormReturn<T>,
  error: Error,
): void {
  const fields = error instanceof ApiError ? error.fieldErrors : undefined
  if (!fields) {
    form.setError('root', { message: error.message })
    return
  }
  for (const [field, message] of Object.entries(fields)) {
    form.setError(field as Path<T>, { message })
  }
}

/** Formulário das telas de conta: campos, erro geral e um botão. */
export function AccountForm<T extends FieldValues>({
  form,
  onSubmit,
  pending,
  submitLabel,
  children,
}: {
  form: UseFormReturn<T>
  onSubmit: (values: T) => void
  pending: boolean
  submitLabel: string
  children: ReactNode
}) {
  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit((values) => onSubmit(values as T))}
        className="flex flex-col gap-4"
      >
        {children}
        {form.formState.errors.root && (
          <p role="alert" className="text-destructive text-sm">
            {form.formState.errors.root.message}
          </p>
        )}
        <Button
          type="submit"
          disabled={pending}
          className="bg-[image:var(--gradient-brand)] text-primary-foreground"
        >
          {submitLabel}
        </Button>
      </form>
    </Form>
  )
}

export function TextField({
  name,
  label,
  type = 'text',
  autoComplete,
  placeholder,
  onInput,
}: {
  name: string
  label: string
  type?: 'text' | 'email' | 'password'
  autoComplete: HTMLInputAutoCompleteAttribute
  placeholder?: string
  /** A pessoa digitou no campo; `setValue` não conta. */
  onInput?: () => void
}) {
  const { control } = useFormContext()
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              {...field}
              type={type}
              autoComplete={autoComplete}
              placeholder={placeholder}
              onInput={onInput}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

/** Senha nova, digitada duas vezes. */
export function NewPasswordFields() {
  return (
    <>
      <TextField
        name="password"
        label="Senha"
        type="password"
        autoComplete="new-password"
      />
      <TextField
        name="confirmPassword"
        label="Repita a senha"
        type="password"
        autoComplete="new-password"
      />
    </>
  )
}

/** O e-mail do link: só para leitura, e deixa o gerenciador de senhas saber de quem é a senha. */
export function LinkEmail({ email }: { email: string }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor="link-email">E-mail</Label>
      <Input
        id="link-email"
        type="email"
        autoComplete="username"
        value={email}
        readOnly
      />
    </div>
  )
}
