import { Module } from '@nestjs/common'
import { loadMaxOrganizationsPerUser } from '../config/env'
import { OrganizationsController } from './organizations.controller'
import {
  MAX_ORGANIZATIONS_PER_USER,
  OrganizationsService,
} from './organizations.service'

@Module({
  controllers: [OrganizationsController],
  providers: [
    {
      provide: MAX_ORGANIZATIONS_PER_USER,
      useFactory: () => loadMaxOrganizationsPerUser(),
    },
    OrganizationsService,
  ],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
