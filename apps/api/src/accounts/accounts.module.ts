import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { MailModule } from '../mail/mail.module'
import { OAuthModule } from '../oauth/oauth.module'
import { OrganizationsModule } from '../organizations/organizations.module'
import { ACCOUNT_CONFIG, accountConfigFromEnv } from './account-config'
import { AccountEmails } from './account-emails'
import { AccountsController } from './accounts.controller'
import { BackgroundTasks } from './background-tasks'
import { ExpiredLinksCleaner } from './expired-links.cleaner'
import { InvitationLinksService } from './invitation-links.service'
import { InvitationsController } from './invitations.controller'
import { InvitationsService } from './invitations.service'
import { LinkLimits } from './link-limits'
import { PasswordResetService } from './password-reset.service'
import { SignupService } from './signup.service'

@Module({
  imports: [AuthModule, MailModule, OAuthModule, OrganizationsModule],
  controllers: [AccountsController, InvitationsController],
  providers: [
    { provide: ACCOUNT_CONFIG, useFactory: accountConfigFromEnv },
    AccountEmails,
    BackgroundTasks,
    ExpiredLinksCleaner,
    InvitationLinksService,
    InvitationsService,
    LinkLimits,
    PasswordResetService,
    SignupService,
  ],
})
export class AccountsModule {}
