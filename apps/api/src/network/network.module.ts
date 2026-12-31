import { Global, Module } from '@nestjs/common'
import { loadAllowedPrivateHosts } from '../config/env'
import { AddressPolicy } from './address-policy'

/** Para onde as conexões das organizações podem ir. */
@Global()
@Module({
  providers: [
    {
      provide: AddressPolicy,
      useFactory: () => new AddressPolicy(loadAllowedPrivateHosts()),
    },
  ],
  exports: [AddressPolicy],
})
export class NetworkModule {}
