import { Module } from '@nestjs/common';
import { WebService } from './web.service';
import { WebPageController } from './web-page.controller';
import { PublicRsvpController } from './public-rsvp.controller';
import { EventsModule } from '../events/events.module';
import { RsvpModule } from '../rsvp/rsvp.module';
import { AnalyticsModule } from '../analytics/analytics.module';

@Module({
  imports: [EventsModule, RsvpModule, AnalyticsModule],
  controllers: [WebPageController, PublicRsvpController],
  providers: [WebService],
})
export class WebModule {}
