import { Logger } from '@nestjs/common'
import { createTransport } from 'nodemailer'
import { type Mail, Mailer } from './mailer'

const TIMEOUT_MS = 10_000

export class SmtpMailer extends Mailer {
  private readonly logger = new Logger('Mail')
  private readonly transport

  constructor(
    url: string,
    private readonly from: string,
  ) {
    super()
    this.transport = createTransport({
      url,
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    })
  }

  async send(mail: Mail): Promise<boolean> {
    try {
      await this.transport.sendMail({ from: this.from, ...mail })
      return true
    } catch (error) {
      // A mensagem do servidor pode repetir o endereço: só os códigos vão ao log (CONTA-08).
      const { code, responseCode } = error as {
        code?: unknown
        responseCode?: unknown
      }
      this.logger.error(
        `email failed to=${maskEmail(mail.to)} code=${code ?? '-'} smtp=${responseCode ?? '-'}`,
      )
      return false
    }
  }
}

/** `davi@exemplo.com` vira `d***@exemplo.com`. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  return `${email.slice(0, 1)}***${email.slice(at)}`
}
