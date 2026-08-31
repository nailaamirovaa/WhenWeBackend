import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { JobsProcessor } from './jobs.processor';
import { JobsScheduler } from './jobs.scheduler';
import { RecurringMaterializerHandler } from './handlers/recurring-materializer.handler';
import { RemindersHandler } from './handlers/reminders.handler';
import { WaitlistSweepHandler } from './handlers/waitlist-sweep.handler';
import { ConfirmedWatcherHandler } from './handlers/confirmed-watcher.handler';
import { TokenHygieneHandler } from './handlers/token-hygiene.handler';
import { StatsRollupHandler } from './handlers/stats-rollup.handler';
import { AttendanceCheckHandler } from './handlers/attendance-check.handler';
import { EventsModule } from '../modules/events/events.module';
import { NotificationsModule } from '../modules/notifications/notifications.module';
import { AnalyticsModule } from '../modules/analytics/analytics.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'jobs' }),
    EventsModule,
    NotificationsModule,
    AnalyticsModule,
  ],
  providers: [
    JobsProcessor,
    JobsScheduler,
    RecurringMaterializerHandler,
    RemindersHandler,
    WaitlistSweepHandler,
    ConfirmedWatcherHandler,
    TokenHygieneHandler,
    StatsRollupHandler,
    AttendanceCheckHandler,
  ],
})
export class JobsModule {}
