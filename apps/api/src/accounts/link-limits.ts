import { Inject, Injectable } from '@nestjs/common'
import { MESSAGES } from '@ninbi/contracts'
import { AppError } from '../common/app-error'
import { Clock } from '../common/clock'
import { RateLimiter } from '../common/rate-limiter'

const HOUR_MS = 60 * 60 * 1000
const LINKS_PER_IP = 5
const LINKS_PER_EMAIL = 5
const INVITATIONS_PER_ORGANIZATION = 30

/** Freios de envio de e-mail, em memória, por hora e por réplica da API. */
@Injectable()
export class LinkLimits {
  private readonly byIp = new RateLimiter(LINKS_PER_IP, HOUR_MS)
  // Separados: pedir contas com o e-mail de alguém não pode travar o "Esqueci minha senha" dele.
  private readonly byEmail = {
    signup: new RateLimiter(LINKS_PER_EMAIL, HOUR_MS),
    passwordReset: new RateLimiter(LINKS_PER_EMAIL, HOUR_MS),
  }
  private readonly byOrganization = new RateLimiter(
    INVITATIONS_PER_ORGANIZATION,
    HOUR_MS,
  )

  constructor(@Inject(Clock) private readonly clock: Clock) {}

  /** Conta e link de senha dividem o mesmo limite por IP (CONTA-06). */
  assertIp(ip: string | undefined): void {
    if (!this.byIp.take(ip ?? '-', this.now())) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', MESSAGES.tooManyLinks)
    }
  }

  /**
   * Falso quando o e-mail já recebeu o bastante, mesmo vindo de vários IPs. Quem pediu não é
   * avisado: a resposta é sempre a mesma.
   */
  takeEmail(kind: 'signup' | 'passwordReset', email: string): boolean {
    return this.byEmail[kind].take(email.toLowerCase(), this.now())
  }

  /** O convite leva texto da organização a qualquer endereço: sem freio, viraria spam. */
  assertOrganization(organizationId: string): void {
    if (!this.byOrganization.take(organizationId, this.now())) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', MESSAGES.tooManyInvitations)
    }
  }

  private now(): number {
    return this.clock.now().getTime()
  }
}
