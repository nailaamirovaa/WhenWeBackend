import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { NotificationsProcessor } from './notifications.processor';
import { APNS_PROVIDER } from './apns/apns-provider.interface';
import { ConsoleApnsProvider } from './apns/console-apns.provider';
import { Http2ApnsProvider } from './apns/http2-apns.provider';

@Module({
  imports: [BullModule.registerQueue({ name: 'notifications' })],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationsProcessor,
    ConsoleApnsProvider,
    Http2ApnsProvider,
    {
      provide: APNS_PROVIDER,
      useFactory: (
        config: ConfigService,
        http2Provider: Http2ApnsProvider,
        consoleProvider: ConsoleApnsProvider,
      ) => {
        return config.get<string>('apns.provider') === 'http2' ? http2Provider : consoleProvider;
      },
      inject: [ConfigService, Http2ApnsProvider, ConsoleApnsProvider],
    },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
