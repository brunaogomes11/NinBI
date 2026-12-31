export interface Mail {
  to: string
  subject: string
  text: string
  html: string
}

/** Envio de e-mail; os testes trocam por um que só guarda as mensagens. */
export abstract class Mailer {
  /** Falso quando o e-mail não saiu; o motivo já foi ao log, e quem chama decide o que dizer. */
  abstract send(mail: Mail): Promise<boolean>
}
