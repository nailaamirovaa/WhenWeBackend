import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { JOB_NAMES } from './jobs.processor';

const DEFAULT_JOB_OPTS = {
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 500 },
  attempts: 5,
  backoff: { type: 'exponential', delay: 10_000 } as const,
};

/** Registers each background job as a repeatable BullMQ job on boot (idempotent — same jobId is a no-op if unchanged). */
@Injectable()
export class JobsScheduler implements OnModuleInit {
  private readonly logger = new Logger('JobsScheduler');

  constructor(@InjectQueue('jobs') private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    await this.upsert(JOB_NAMES.RECURRING_MATERIALIZER, 15 * 60_000);
    await this.upsert(JOB_NAMES.REMINDERS, 15 * 60_000);
    await this.upsert(JOB_NAMES.WAITLIST_SWEEP, 5 * 60_000);
    await this.upsert(JOB_NAMES.CONFIRMED_WATCHER, 5 * 60_000);
    await this.upsert(JOB_NAMES.SUBSCRIPTION_RECONCILIATION, 6 * 3600_000);
    await this.upsert(JOB_NAMES.TOKEN_HYGIENE, 24 * 3600_000);
    await this.upsert(JOB_NAMES.STATS_ROLLUP, 24 * 3600_000);
    this.logger.log('Repeatable jobs scheduled.');
  }

  private async upsert(name: string, everyMs: number): Promise<void> {
    await this.queue.add(
      name,
      {},
      { ...DEFAULT_JOB_OPTS, jobId: `repeat:${name}`, repeat: { every: everyMs } },
    );
  }
}
