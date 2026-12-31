import { type ReactNode, useId } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BrandMark } from '../shell/BrandMark'

/** O cartão das telas de fora do app: entrar, criar conta, senha e convite. */
export function AuthLayout({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <main className="ocean-auth" aria-labelledby={id}>
      <Card className="w-full max-w-md">
        <CardHeader className="items-center gap-4">
          <BrandMark />
          <CardTitle className="text-xl">
            <h1 id={id}>{title}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">{children}</CardContent>
      </Card>
    </main>
  )
}
