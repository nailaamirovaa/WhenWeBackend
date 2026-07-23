import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { JwsVerifierService } from './appstore/jws-verifier.service';
import { AppStoreServerApiService } from './appstore/app-store-server-api.service';

@Module({
  controllers: [BillingController],
  providers: [BillingService, JwsVerifierService, AppStoreServerApiService],
  exports: [BillingService, JwsVerifierService, AppStoreServerApiService],
})
export class BillingModule {}
