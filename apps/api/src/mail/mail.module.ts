import { Module } from '@nestjs/common'
import { loadMailConfig } from '../config/env'
import { Mailer } from './mailer'
import { SmtpMailer } from './smtp-mailer'

@Module({
  providers: [
    {
      provide: Mailer,
      useFactory: () => {
        const { smtpUrl, from } = loadMailConfig()
        return new SmtpMailer(smtpUrl, from)
      },
    },
  ],
  exports: [Mailer],
})
export class MailModule {}
