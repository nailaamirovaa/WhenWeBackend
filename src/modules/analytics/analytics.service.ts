import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AnalyticsEventDto } from './dto/analytics-event.dto';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async ingest(userId: string | undefined, dto: AnalyticsEventDto) {
    return this.prisma.analyticsEvent.create({
      data: {
        userId,
        name: dto.name,
        props: (dto.props ?? {}) as Prisma.InputJsonValue,
        clientTs: new Date(dto.client_ts),
      },
    });
  }

  async ingestBatch(userId: string | undefined, events: AnalyticsEventDto[]) {
    await this.prisma.analyticsEvent.createMany({
      data: events.map((e) => ({
        userId,
        name: e.name,
        props: (e.props ?? {}) as Prisma.InputJsonValue,
        clientTs: new Date(e.client_ts),
      })),
    });
    return { ingested: events.length };
  }

  /**
   * North-star metric (§11): a group with >=1 event and >=3 RSVPs in the
   * trailing 7 days. Implemented as a query rather than a Postgres
   * materialized view to avoid an extra migration for v1 — swap this method's
   * body for a `REFRESH MATERIALIZED VIEW` read if/when volume demands it.
   */
  async getWeeklyActiveGroups(): Promise<string[]> {
    const since = new Date(Date.now() - 7 * 86_400_000);

    const groups = await this.prisma.group.findMany({
      where: { deletedAt: null, events: { some: { createdAt: { gte: since } } } },
      select: { id: true },
    });

    const active: string[] = [];
    for (const group of groups) {
      const rsvpCount = await this.prisma.rsvpHistory.count({
        where: { recordedAt: { gte: since }, membership: { groupId: group.id } },
      });
      if (rsvpCount >= 3) active.push(group.id);
    }
    return active;
  }
}
