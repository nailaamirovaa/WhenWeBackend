import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotFoundException } from '../../common/errors/app.exception';
import { RsvpResponse, RsvpSource } from '@prisma/client';
import { EventsService } from '../events/events.service';
import { WaitlistService } from '../waitlist/waitlist.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class RsvpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly waitlistService: WaitlistService,
    private readonly notifications: NotificationsService,
  ) {}

  async upsertRsvp(
    eventId: string,
    membershipId: string,
    response: RsvpResponse,
    guestCount: number,
    source: RsvpSource,
  ) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt) throw new NotFoundException('Event');

    const rsvp = await this.prisma.rsvp.upsert({
      where: { eventId_membershipId: { eventId, membershipId } },
      update: { response, guestCount, source, respondedAt: new Date() },
      create: { eventId, membershipId, response, guestCount, source },
    });

    await this.prisma.rsvpHistory.create({
      data: { eventId, membershipId, response, guestCount, source },
    });

    if (response === 'going') {
      await this.reconcileCapacity(eventId, membershipId, event.capacity);
    } else {
      await this.waitlistService.removeEntry(eventId, membershipId);
    }

    await this.eventsService.recomputeStatus(eventId);
    await this.notifyGroupOfChange(event.groupId, eventId, membershipId);

    return rsvp;
  }

  async markAttendance(eventId: string, membershipId: string, attended: boolean) {
    const rsvp = await this.prisma.rsvp.findUnique({
      where: { eventId_membershipId: { eventId, membershipId } },
    });
    if (!rsvp) throw new NotFoundException('Rsvp');

    return this.prisma.rsvp.update({
      where: { eventId_membershipId: { eventId, membershipId } },
      data: { attended },
    });
  }

  async removeRsvp(eventId: string, membershipId: string) {
    await this.prisma.rsvp.deleteMany({ where: { eventId, membershipId } });
    await this.waitlistService.removeEntry(eventId, membershipId);
    await this.eventsService.recomputeStatus(eventId);
  }

  private async reconcileCapacity(eventId: string, membershipId: string, capacity: number | null) {
    if (!capacity) {
      await this.waitlistService.removeEntry(eventId, membershipId);
      return;
    }

    const [goingRsvps, waitingEntries] = await Promise.all([
      this.prisma.rsvp.findMany({ where: { eventId, response: 'going' } }),
      this.prisma.waitlistEntry.findMany({ where: { eventId, state: 'waiting' } }),
    ]);

    const waitingIds = new Set(waitingEntries.map((w) => w.membershipId));
    const seatedExcludingSelf = goingRsvps.filter(
      (r) => r.membershipId !== membershipId && !waitingIds.has(r.membershipId),
    ).length;

    if (seatedExcludingSelf >= capacity) {
      await this.waitlistService.addEntry(eventId, membershipId);
    } else {
      await this.waitlistService.removeEntry(eventId, membershipId);
    }
  }

  private async notifyGroupOfChange(groupId: string, eventId: string, changedMembershipId: string) {
    const counts = await this.eventsService.computeCounts(eventId);
    const memberships = await this.prisma.membership.findMany({
      where: { groupId, status: 'active', userId: { not: null } },
    });
    for (const m of memberships) {
      if (m.userId && m.id !== changedMembershipId) {
        await this.notifications.notifyUser(m.userId, 'rsvp_changes', {
          event_id: eventId,
          going: counts.going,
        });
      }
    }
  }
}
