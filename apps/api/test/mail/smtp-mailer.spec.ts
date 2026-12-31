import { createServer, type Server } from 'node:net'
import { Logger } from '@nestjs/common'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SmtpMailer } from '../../src/mail/smtp-mailer'

const MAIL = {
  to: 'davi@exemplo.com',
  subject: 'Confirme',
  text: 'Definir senha: https://bi.teste/cadastro/senha#token-secreto',
  html: '<p>oi</p>',
}

let server: Server | undefined
afterEach(() => {
  server?.close()
  server = undefined
  vi.restoreAllMocks()
})

/** Servidor SMTP mínimo; `refuse` responde ao destinatário com erro. */
async function smtp(refuse = false) {
  const received: string[] = []
  const answer = (text: string): string => {
    if (text.endsWith('\r\n.\r\n')) return '250 ok'
    if (/^RCPT/i.test(text) && refuse) return `550 no ${MAIL.to}`
    if (/^DATA/i.test(text)) return '354 go'
    return /^QUIT/i.test(text) ? '221 bye' : '250 ok'
  }
  server = createServer((socket) => {
    socket.on('error', () => {})
    socket.on('data', (chunk) => {
      received.push(chunk.toString())
      socket.write(`${answer(chunk.toString())}\r\n`)
    })
    socket.write('220 teste\r\n')
  })
  await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done))
  const { port } = server.address() as { port: number }
  return { url: `smtp://127.0.0.1:${port}`, received }
}

describe('envio por SMTP', () => {
  it('CONTA-08 entrega o e-mail com o remetente configurado', async () => {
    const { url, received } = await smtp()
    const mailer = new SmtpMailer(url, 'NinBI <ninbi@exemplo.com>')
    expect(await mailer.send(MAIL)).toBe(true)
    const all = received.join('')
    expect(all).toContain('MAIL FROM:<ninbi@exemplo.com>')
    expect(all).toContain('RCPT TO:<davi@exemplo.com>')
  })

  it('CONTA-08 a falha volta como falso e vai ao log sem o link nem o endereço inteiro', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockReturnValue()
    const { url } = await smtp(true)
    expect(await new SmtpMailer(url, 'ninbi@exemplo.com').send(MAIL)).toBe(
      false,
    )
    const logged = JSON.stringify(error.mock.calls)
    expect(logged).toContain('d***@exemplo.com')
    expect(logged).toContain('550')
    expect(logged).not.toMatch(/davi@|token-secreto/)
  })
})
