import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../../common/redis/redis.module';
import { AnalyticsService } from '../../modules/analytics/analytics.service';

/** Nightly per-group aggregation (§7) — precomputes the north-star "weekly active group" set. */
@Injectable()
export class StatsRollupHandler {
  private readonly logger = new Logger('StatsRollupHandler');

  constructor(
    private readonly analyticsService: AnalyticsService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async run(): Promise<void> {
    const activeGroupIds = await this.analyticsService.getWeeklyActiveGroups();
    await this.redis.set(
      'stats:weekly_active_groups',
      JSON.stringify({ group_ids: activeGroupIds, computed_at: new Date().toISOString() }),
      'EX',
      36 * 3600,
    );
    this.logger.log(`Stats rollup: ${activeGroupIds.length} weekly-active groups.`);
  }
}
