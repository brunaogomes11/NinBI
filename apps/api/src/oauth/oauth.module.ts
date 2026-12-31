import { Module } from '@nestjs/common'
import { OrganizationsModule } from '../organizations/organizations.module'
import { CIMD_FETCHER, HttpsCimdFetcher } from './cimd-fetcher'
import { OAuthController } from './oauth.controller'
import { OAuthAuthorizeService } from './oauth-authorize.service'
import { OAuthClientsService } from './oauth-clients.service'
import { OAUTH_CONFIG, oauthConfigFromEnv } from './oauth-config'
import { OAuthGrantsService } from './oauth-grants.service'
import { OAuthMetadataController } from './oauth-metadata.controller'
import { NinbiTokenVerifier } from './oauth-token-verifier'
import { OAuthTokensService } from './oauth-tokens.service'

@Module({
  imports: [OrganizationsModule],
  controllers: [OAuthController, OAuthMetadataController],
  providers: [
    { provide: OAUTH_CONFIG, useFactory: oauthConfigFromEnv },
    { provide: CIMD_FETCHER, useClass: HttpsCimdFetcher },
    OAuthClientsService,
    OAuthAuthorizeService,
    OAuthTokensService,
    OAuthGrantsService,
    NinbiTokenVerifier,
  ],
  exports: [OAUTH_CONFIG, OAuthGrantsService, NinbiTokenVerifier],
})
export class OAuthModule {}
