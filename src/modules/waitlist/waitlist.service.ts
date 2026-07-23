import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class WaitlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  async addEntry(eventId: string, membershipId: string) {
    const existing = await this.prisma.waitlistEntry.findUnique({
      where: { eventId_membershipId: { eventId, membershipId } },
    });
    if (existing) {
      return this.prisma.waitlistEntry.update({
        where: { id: existing.id },
        data: { state: 'waiting', promotedAt: null },
      });
    }

    const last = await this.prisma.waitlistEntry.findFirst({
      where: { eventId, state: 'waiting' },
      orderBy: { position: 'desc' },
    });

    return this.prisma.waitlistEntry.create({
      data: { eventId, membershipId, position: (last?.position ?? 0) + 1, state: 'waiting' },
    });
  }

  async removeEntry(eventId: string, membershipId: string) {
    await this.prisma.waitlistEntry.updateMany({
      where: { eventId, membershipId, state: 'waiting' },
      data: { state: 'expired' },
    });
  }

  async list(eventId: string) {
    return this.prisma.waitlistEntry.findMany({
      where: { eventId, state: 'waiting' },
      orderBy: { position: 'asc' },
      include: { membership: true },
    });
  }

  /** Promotes up to `slots` waiting entries; returns the promoted rows. */
  async promoteNext(eventId: string, slots = 1) {
    if (slots <= 0) return [];

    const waiting = await this.prisma.waitlistEntry.findMany({
      where: { eventId, state: 'waiting' },
      orderBy: { position: 'asc' },
      take: slots,
      include: { membership: true },
    });

    const promoted = [];
    for (const entry of waiting) {
      const updated = await this.prisma.waitlistEntry.update({
        where: { id: entry.id },
        data: { state: 'promoted', promotedAt: new Date() },
      });
      promoted.push(updated);

      this.realtime.emitToEvent(eventId, 'waitlist.promoted', {
        event_id: eventId,
        membership_id: entry.membershipId,
      });

      if (entry.membership.userId) {
        await this.notifications.notifyUser(entry.membership.userId, 'waitlist_promoted', {
          event_id: eventId,
        });
      }
    }
    return promoted;
  }

  async isWaiting(eventId: string, membershipId: string): Promise<boolean> {
    const entry = await this.prisma.waitlistEntry.findUnique({
      where: { eventId_membershipId: { eventId, membershipId } },
    });
    return entry?.state === 'waiting';
  }
}
