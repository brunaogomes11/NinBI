import { type Mail, Mailer } from '../../src/mail/mailer'

/** Guarda os e-mails em vez de enviar. */
export class FakeMailer extends Mailer {
  readonly sent: Mail[] = []
  /** `true` simula o servidor de e-mail fora do ar. */
  failing = false

  async send(mail: Mail): Promise<boolean> {
    if (this.failing) return false
    this.sent.push(mail)
    return true
  }

  /** O token do link do último e-mail enviado ao endereço. */
  tokenFor(email: string): string {
    const mail = this.sent.findLast((item) => item.to === email)
    const token = /#([\w-]+)/.exec(mail?.text ?? '')?.[1]
    if (!token) throw new Error(`nenhum link enviado a ${email}`)
    return token
  }
}
