import { Injectable, Logger } from '@nestjs/common';
import { nanoid } from 'nanoid';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationsService } from '../../modules/notifications/notifications.service';
import { nextOccurrences } from '../../modules/recurring/recurrence.util';

/** Materializes the next occurrence of each active RecurringSeries and posts the weekly ask (§7). */
@Injectable()
export class RecurringMaterializerHandler {
  private readonly logger = new Logger('RecurringMaterializerHandler');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async run(): Promise<void> {
    const series = await this.prisma.recurringSeries.findMany({
      where: { active: true, nextRunAt: { not: null } },
      include: { group: true },
    });

    for (const s of series) {
      try {
        await this.materializeOne(s);
      } catch (err) {
        this.logger.error(`Failed to materialize series ${s.id}: ${(err as Error).message}`);
      }
    }
  }

  private async materializeOne(series: any): Promise<void> {
    const askOffsetDays = parseInt((series.askOffset ?? '3d').replace('d', ''), 10) || 3;
    const postAt = new Date(series.nextRunAt.getTime() - askOffsetDays * 86_400_000);
    if (new Date() < postAt) return;

    const already = await this.prisma.event.findFirst({
      where: { recurringSeriesId: series.id, startsAt: series.nextRunAt },
    });

    if (!already) {
      const template = series.template as Record<string, any>;
      const event = await this.prisma.event.create({
        data: {
          groupId: series.groupId,
          title: template.title,
          activityType: series.group.activityType,
          startsAt: series.nextRunAt,
          timeZone: series.timeZone,
          durationMin: template.duration_min ?? 90,
          locationName: template.location_name,
          locationAddress: template.location_address,
          capacity: template.capacity,
          minPlayers: template.min_players,
          costPerPerson: template.cost_per_person,
          currency: template.currency ?? 'USD',
          waitlistEnabled: !!template.waitlist_enabled,
          status: 'open',
          recurringSeriesId: series.id,
          createdBy: series.group.ownerId,
          shareSlug: nanoid(12),
        },
      });

      const memberships = await this.prisma.membership.findMany({
        where: { groupId: series.groupId, status: 'active', userId: { not: null } },
      });
      for (const m of memberships) {
        if (m.userId) {
          await this.notifications.notifyUser(m.userId, 'weekly_recurring_ask', {
            event_id: event.id,
          });
        }
      }
    }

    const spec = {
      rrule: series.rrule,
      weekdays: series.weekdays,
      time: series.time,
      interval: series.interval,
      timeZone: series.timeZone,
    };
    const [next] = nextOccurrences(spec, series.nextRunAt, 1);

    await this.prisma.recurringSeries.update({
      where: { id: series.id },
      data: { nextRunAt: next ?? null },
    });
  }
}
