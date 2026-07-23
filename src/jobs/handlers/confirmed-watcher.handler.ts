import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EventsService } from '../../modules/events/events.service';

/** Ensures confirmed/open transitions stay correct and auto-completes events past their end time (§3.3, §7). */
@Injectable()
export class ConfirmedWatcherHandler {
  private readonly logger = new Logger('ConfirmedWatcherHandler');

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  async run(): Promise<void> {
    const openEvents = await this.prisma.event.findMany({
      where: {
        status: { in: ['open', 'confirmed'] },
        deletedAt: null,
        minPlayers: { not: null },
        startsAt: { gte: new Date() },
      },
      select: { id: true },
    });

    for (const event of openEvents) {
      try {
        await this.eventsService.recomputeStatus(event.id);
      } catch (err) {
        this.logger.error(
          `Confirmed watcher failed for event ${event.id}: ${(err as Error).message}`,
        );
      }
    }

    const overdue = await this.prisma.event.findMany({
      where: { status: { in: ['open', 'confirmed'] }, deletedAt: null },
    });
    const now = Date.now();
    for (const event of overdue) {
      const endsAt = event.startsAt.getTime() + event.durationMin * 60_000;
      if (endsAt < now) {
        await this.prisma.event.update({
          where: { id: event.id },
          data: { status: 'completed', completedAt: new Date() },
        });
      }
    }
  }
}
