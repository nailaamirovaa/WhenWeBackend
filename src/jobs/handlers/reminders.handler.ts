import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../../common/prisma/prisma.service';
import { REDIS_CLIENT } from '../../common/redis/redis.module';
import { NotificationsService } from '../../modules/notifications/notifications.service';

const DAY_BEFORE_WINDOW_MS = 24 * 60 * 60 * 1000;
const DAY_BEFORE_WINDOW_SLACK_MS = 60 * 60 * 1000; // job runs hourly-ish; give it a 1h catch window
const PRE_EVENT_WINDOW_MS = 2 * 60 * 60 * 1000;
const PRE_EVENT_WINDOW_SLACK_MS = 15 * 60 * 1000;

/** Day-before nudges to non-responders + pre-event reminders to `going` members (§7). */
@Injectable()
export class RemindersHandler {
  private readonly logger = new Logger('RemindersHandler');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async run(): Promise<void> {
    await this.sendDayBeforeNudges();
    await this.sendPreEventReminders();
  }

  private async sendDayBeforeNudges(): Promise<void> {
    const now = Date.now();
    const events = await this.prisma.event.findMany({
      where: {
        status: { in: ['open', 'confirmed'] },
        deletedAt: null,
        startsAt: {
          gte: new Date(now + DAY_BEFORE_WINDOW_MS - DAY_BEFORE_WINDOW_SLACK_MS),
          lte: new Date(now + DAY_BEFORE_WINDOW_MS + DAY_BEFORE_WINDOW_SLACK_MS),
        },
      },
    });

    for (const event of events) {
      const memberships = await this.prisma.membership.findMany({
        where: { groupId: event.groupId, status: 'active', userId: { not: null } },
      });
      const rsvps = await this.prisma.rsvp.findMany({ where: { eventId: event.id } });
      const respondedIds = new Set(rsvps.map((r) => r.membershipId));

      for (const m of memberships) {
        if (!m.userId || respondedIds.has(m.id)) continue;
        if (!(await this.claim(`day_before:${event.id}:${m.userId}`))) continue;
        await this.notifications.notifyUser(m.userId, 'day_before_nudge', { event_id: event.id });
      }
    }
  }

  private async sendPreEventReminders(): Promise<void> {
    const now = Date.now();
    const events = await this.prisma.event.findMany({
      where: {
        status: 'confirmed',
        deletedAt: null,
        startsAt: {
          gte: new Date(now + PRE_EVENT_WINDOW_MS - PRE_EVENT_WINDOW_SLACK_MS),
          lte: new Date(now + PRE_EVENT_WINDOW_MS + PRE_EVENT_WINDOW_SLACK_MS),
        },
      },
    });

    for (const event of events) {
      const going = await this.prisma.rsvp.findMany({
        where: { eventId: event.id, response: 'going' },
        include: { membership: true },
      });
      for (const rsvp of going) {
        const userId = rsvp.membership.userId;
        if (!userId) continue;
        if (!(await this.claim(`pre_event:${event.id}:${userId}`))) continue;
        // Reuses the day_before_nudge toggle — the schema doesn't split "remind non-responders"
        // from "remind confirmed goers" into separate preferences (see DECISIONS.md).
        await this.notifications.notifyUser(userId, 'day_before_nudge', { event_id: event.id });
      }
    }
  }

  /** Redis-backed once-only guard so repeated sweeps don't double-send within the same window. */
  private async claim(key: string): Promise<boolean> {
    const set = await this.redis.set(`reminder:${key}`, '1', 'EX', 26 * 3600, 'NX');
    return set !== null;
  }
}
