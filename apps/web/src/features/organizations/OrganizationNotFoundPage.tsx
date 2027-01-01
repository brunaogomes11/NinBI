import { MESSAGES } from '@ninbi/contracts'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useSession } from '@/features/auth/useSession'
import { BrandMark } from '@/features/shell/BrandMark'

/** A mesma página para a organização que não existe e para a de que a pessoa não participa (TROCA-04). */
export function OrganizationNotFoundPage() {
  const { user } = useSession()
  return (
    <main className="ocean-auth">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center gap-4">
          <BrandMark />
          <CardTitle className="text-center text-xl">
            <h1>{MESSAGES.organizationNotFound}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="mb-2 text-center text-muted-foreground">
            {MESSAGES.organizationNotFoundHint}
          </p>
          <Button asChild variant="outline">
            <Link to={user?.siteUrl ?? '/'}>Ir para a página inicial</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  )
}
