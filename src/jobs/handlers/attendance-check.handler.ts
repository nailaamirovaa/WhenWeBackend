import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../../common/prisma/prisma.service';
import { REDIS_CLIENT } from '../../common/redis/redis.module';
import { NotificationsService } from '../../modules/notifications/notifications.service';

const AFTER_EVENT_WINDOW_MS = 2 * 60 * 60 * 1000;
const AFTER_EVENT_WINDOW_SLACK_MS = 30 * 60 * 1000;

@Injectable()
export class AttendanceCheckHandler {
  private readonly logger = new Logger('AttendanceCheckHandler');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async run(): Promise<void> {
    const now = Date.now();
    const events = await this.prisma.event.findMany({
      where: {
        status: 'completed',
        deletedAt: null,
        completedAt: {
          gte: new Date(now - AFTER_EVENT_WINDOW_MS - AFTER_EVENT_WINDOW_SLACK_MS),
          lte: new Date(now - AFTER_EVENT_WINDOW_MS + AFTER_EVENT_WINDOW_SLACK_MS),
        },
      },
    });

    for (const event of events) {
      const pending = await this.prisma.rsvp.findMany({
        where: { eventId: event.id, response: 'going', attended: null },
        include: { membership: true },
      });

      for (const rsvp of pending) {
        const userId = rsvp.membership.userId;
        if (!userId) continue;
        if (!(await this.claim(`attendance_check:${event.id}:${userId}`))) continue;
        await this.notifications.notifyUser(userId, 'attendance_check', { event_id: event.id });
      }
    }
  }

  private async claim(key: string): Promise<boolean> {
    const set = await this.redis.set(`reminder:${key}`, '1', 'EX', 26 * 3600, 'NX');
    return set !== null;
  }
}
