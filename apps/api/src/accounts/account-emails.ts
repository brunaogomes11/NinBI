import { Inject, Injectable } from '@nestjs/common'
import { ROLE_LABELS, type Role } from '@ninbi/contracts'
import { type Mail, Mailer } from '../mail/mailer'
import { ACCOUNT_CONFIG, type AccountConfig } from './account-config'

interface Content {
  subject: string
  paragraphs: string[]
  actions: { label: string; url: string }[]
}

const IGNORE = 'Se você não pediu isto, ignore este e-mail.'

/**
 * Os e-mails da conta. O token vai no fragmento (`#`), que o navegador não manda ao servidor nem
 * a outros sites. Só o convite leva texto escrito por alguém: os outros vão a qualquer endereço
 * que um estranho digitar.
 */
@Injectable()
export class AccountEmails {
  constructor(
    @Inject(Mailer) private readonly mailer: Mailer,
    @Inject(ACCOUNT_CONFIG) private readonly config: AccountConfig,
  ) {}

  signup(to: string, token: string): Promise<boolean> {
    return this.send(to, {
      subject: 'Confirme seu e-mail no NinBI',
      paragraphs: [
        'Abra o link para definir sua senha e criar sua conta no NinBI. Ele vale por 24 horas.',
        IGNORE,
      ],
      actions: [
        { label: 'Definir senha', url: this.url('/cadastro/senha', token) },
      ],
    })
  }

  accountExists(to: string): Promise<boolean> {
    return this.send(to, {
      subject: 'Você já tem conta no NinBI',
      paragraphs: [
        'Alguém pediu para criar uma conta com este e-mail, mas ela já existe. Entre com sua senha ou defina uma nova.',
        IGNORE,
      ],
      actions: [
        { label: 'Entrar', url: this.url('/entrar') },
        { label: 'Definir uma nova senha', url: this.url('/esqueci-senha') },
      ],
    })
  }

  passwordReset(to: string, token: string): Promise<boolean> {
    return this.send(to, {
      subject: 'Defina uma nova senha no NinBI',
      paragraphs: [
        'Abra o link para definir uma nova senha. Ele vale por 1 hora.',
        `${IGNORE} Sua senha continua a mesma.`,
      ],
      actions: [
        { label: 'Definir nova senha', url: this.url('/nova-senha', token) },
      ],
    })
  }

  invitation(
    to: string,
    input: {
      token: string
      organizationName: string
      invitedBy: string
      role: Role
    },
  ): Promise<boolean> {
    return this.send(to, {
      subject: `Convite para ${input.organizationName} no NinBI`,
      paragraphs: [
        `${input.invitedBy} convidou você para a organização ${input.organizationName}, como ${ROLE_LABELS[input.role]}. O link vale por 7 dias.`,
        'Se você não conhece quem convidou, ignore este e-mail.',
      ],
      actions: [
        { label: 'Ver convite', url: this.url('/convite', input.token) },
      ],
    })
  }

  private url(path: string, token?: string): string {
    return `${this.config.publicUrl}${path}${token ? `#${token}` : ''}`
  }

  private send(to: string, content: Content): Promise<boolean> {
    return this.mailer.send({ to, ...render(content) })
  }
}

function render({ subject, paragraphs, actions }: Content): Omit<Mail, 'to'> {
  const text = [
    ...paragraphs,
    ...actions.map(({ label, url }) => `${label}: ${url}`),
  ].join('\n\n')
  const html = [
    ...paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    ...actions.map(
      ({ label, url }) =>
        `<p><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></p>`,
    ),
  ].join('')
  return { subject, text, html }
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => HTML_ESCAPES[char] ?? char)
}
