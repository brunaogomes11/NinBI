import { Module } from '@nestjs/common'
import {
  ACCOUNT_CONFIG,
  accountConfigFromEnv,
} from '../accounts/account-config'
import { loadMaxOrganizationsPerUser } from '../config/env'
import { OrganizationController } from './organization.controller'
import { OrganizationLifecycleService } from './organization-lifecycle.service'
import { OrganizationsController } from './organizations.controller'
import {
  MAX_ORGANIZATIONS_PER_USER,
  OrganizationsService,
} from './organizations.service'

@Module({
  controllers: [OrganizationsController, OrganizationController],
  providers: [
    { provide: ACCOUNT_CONFIG, useFactory: accountConfigFromEnv },
    OrganizationLifecycleService,
    {
      provide: MAX_ORGANIZATIONS_PER_USER,
      useFactory: () => loadMaxOrganizationsPerUser(),
    },
    OrganizationsService,
  ],
  exports: [ACCOUNT_CONFIG, OrganizationLifecycleService, OrganizationsService],
})
export class OrganizationsModule {}
