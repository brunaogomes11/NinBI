import { Global, Module } from '@nestjs/common'
import { Clock } from '../common/clock'
import { loadOrganizationLimits } from '../config/env'
import { OrganizationLimits } from './organization-limits'
import { QuerySlots } from './query-slots'

/** O quanto cada organização pode usar, igual para todas. */
@Global()
@Module({
  providers: [
    {
      provide: OrganizationLimits,
      inject: [Clock],
      useFactory: (clock: Clock) =>
        new OrganizationLimits(loadOrganizationLimits(), clock),
    },
    {
      provide: QuerySlots,
      useFactory: () => new QuerySlots(loadOrganizationLimits().queries),
    },
  ],
  exports: [OrganizationLimits, QuerySlots],
})
export class LimitsModule {}
