import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EventsService } from '../../modules/events/events.service';

/** Safety-net sweep: re-runs the waitlist-fill + confirm/open logic in case a request-path update was missed. */
@Injectable()
export class WaitlistSweepHandler {
  private readonly logger = new Logger('WaitlistSweepHandler');

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  async run(): Promise<void> {
    const events = await this.prisma.event.findMany({
      where: {
        status: { in: ['open', 'confirmed'] },
        deletedAt: null,
        startsAt: { gte: new Date() },
        waitlistEnabled: true,
      },
      select: { id: true },
    });

    for (const event of events) {
      try {
        await this.eventsService.recomputeStatus(event.id);
      } catch (err) {
        this.logger.error(`Waitlist sweep failed for event ${event.id}: ${(err as Error).message}`);
      }
    }
  }
}
