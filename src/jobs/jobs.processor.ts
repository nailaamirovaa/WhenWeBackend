import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { RecurringMaterializerHandler } from './handlers/recurring-materializer.handler';
import { RemindersHandler } from './handlers/reminders.handler';
import { WaitlistSweepHandler } from './handlers/waitlist-sweep.handler';
import { ConfirmedWatcherHandler } from './handlers/confirmed-watcher.handler';
import { TokenHygieneHandler } from './handlers/token-hygiene.handler';
import { StatsRollupHandler } from './handlers/stats-rollup.handler';
import { AttendanceCheckHandler } from './handlers/attendance-check.handler';

export const JOB_NAMES = {
  RECURRING_MATERIALIZER: 'recurring-materializer',
  REMINDERS: 'reminders',
  WAITLIST_SWEEP: 'waitlist-sweep',
  CONFIRMED_WATCHER: 'confirmed-watcher',
  TOKEN_HYGIENE: 'token-hygiene',
  STATS_ROLLUP: 'stats-rollup',
  ATTENDANCE_CHECK: 'attendance-check',
} as const;

@Processor('jobs')
export class JobsProcessor extends WorkerHost {
  private readonly logger = new Logger('JobsProcessor');

  constructor(
    private readonly recurringMaterializer: RecurringMaterializerHandler,
    private readonly reminders: RemindersHandler,
    private readonly waitlistSweep: WaitlistSweepHandler,
    private readonly confirmedWatcher: ConfirmedWatcherHandler,
    private readonly tokenHygiene: TokenHygieneHandler,
    private readonly statsRollup: StatsRollupHandler,
    private readonly attendanceCheck: AttendanceCheckHandler,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    this.logger.debug(`Running job ${job.name} (#${job.id})`);
    switch (job.name) {
      case JOB_NAMES.RECURRING_MATERIALIZER:
        return this.recurringMaterializer.run();
      case JOB_NAMES.REMINDERS:
        return this.reminders.run();
      case JOB_NAMES.WAITLIST_SWEEP:
        return this.waitlistSweep.run();
      case JOB_NAMES.CONFIRMED_WATCHER:
        return this.confirmedWatcher.run();
      case JOB_NAMES.TOKEN_HYGIENE:
        return this.tokenHygiene.run();
      case JOB_NAMES.STATS_ROLLUP:
        return this.statsRollup.run();
      case JOB_NAMES.ATTENDANCE_CHECK:
        return this.attendanceCheck.run();
      default:
        this.logger.warn(`Unknown job name: ${job.name}`);
    }
  }
}
