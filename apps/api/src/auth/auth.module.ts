import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { OAuthModule } from '../oauth/oauth.module'
import { OrganizationsModule } from '../organizations/organizations.module'
import { AccountPasswordService } from './account-password.service'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { LoginThrottleService } from './login-throttle.service'
import { OrganizationGuard } from './organization.guard'
import { PasswordHasher } from './password-hasher'
import { PermissionGuard } from './permission.guard'
import { SessionGuard } from './session.guard'
import { SessionService } from './session.service'

@Module({
  imports: [OAuthModule, OrganizationsModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccountPasswordService,
    PasswordHasher,
    SessionService,
    LoginThrottleService,
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: OrganizationGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
  exports: [
    AccountPasswordService,
    AuthService,
    PasswordHasher,
    SessionService,
    LoginThrottleService,
  ],
})
export class AuthModule {}
