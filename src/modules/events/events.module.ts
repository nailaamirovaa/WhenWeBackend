import { forwardRef, Module } from '@nestjs/common';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { OgImageController } from './og-image.controller';
import { RealtimeModule } from '../realtime/realtime.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { WaitlistModule } from '../waitlist/waitlist.module';

@Module({
  imports: [RealtimeModule, NotificationsModule, forwardRef(() => WaitlistModule)],
  controllers: [EventsController, OgImageController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
