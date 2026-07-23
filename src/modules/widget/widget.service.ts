import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../../common/prisma/prisma.service';
import { REDIS_CLIENT } from '../../common/redis/redis.module';

const CACHE_TTL_SECONDS = 60;

@Injectable()
export class WidgetService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async getNext(userId: string) {
    const cacheKey = `widget:next:${userId}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const event = await this.prisma.event.findFirst({
      where: {
        deletedAt: null,
        status: { in: ['open', 'confirmed'] },
        startsAt: { gte: new Date() },
        group: { memberships: { some: { userId, status: 'active' } } },
      },
      orderBy: { startsAt: 'asc' },
      include: { group: true },
    });

    if (!event) {
      const empty = { has_event: false };
      await this.redis.set(cacheKey, JSON.stringify(empty), 'EX', CACHE_TTL_SECONDS);
      return empty;
    }

    const [goingRsvps, waitingEntries] = await Promise.all([
      this.prisma.rsvp.findMany({ where: { eventId: event.id, response: 'going' } }),
      this.prisma.waitlistEntry.findMany({ where: { eventId: event.id, state: 'waiting' } }),
    ]);
    const waitingIds = new Set(waitingEntries.map((w) => w.membershipId));
    const going = goingRsvps.filter((r) => !waitingIds.has(r.membershipId));

    const memberships = await this.prisma.membership.findMany({
      where: { id: { in: going.slice(0, 5).map((r) => r.membershipId) } },
    });

    const payload = {
      has_event: true,
      event_id: event.id,
      group_emoji: event.group.emoji,
      activity_type: event.activityType,
      title: event.title,
      starts_at: event.startsAt,
      time_zone: event.timeZone,
      going: going.length,
      capacity: event.capacity,
      confirmed: event.status === 'confirmed',
      going_avatars: memberships.map((m) => ({
        display_name: m.displayName,
        avatar_url: m.avatarUrl,
      })),
    };

    await this.redis.set(cacheKey, JSON.stringify(payload), 'EX', CACHE_TTL_SECONDS);
    return payload;
  }
}
