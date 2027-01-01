import { Module } from '@nestjs/common'
import { AccountsModule } from '../accounts/accounts.module'
import { OrganizationsModule } from '../organizations/organizations.module'
import { PlatformController } from './platform.controller'
import { PlatformService } from './platform.service'

@Module({
  imports: [AccountsModule, OrganizationsModule],
  controllers: [PlatformController],
  providers: [PlatformService],
})
export class PlatformModule {}
