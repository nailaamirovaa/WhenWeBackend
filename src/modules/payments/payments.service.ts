import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { GroupAuthzService } from '../../common/authz/group-authz.service';
import { NotFoundException } from '../../common/errors/app.exception';
import { MarkPaidDto } from './dto/mark-paid.dto';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: GroupAuthzService,
  ) {}

  async getSettlement(eventId: string, userId: string) {
    const event = await this.requireEvent(eventId);
    await this.authz.requireMembership(event.groupId, userId);

    const seatedMembershipIds = await this.seatedGoingMembershipIds(eventId);
    const memberships = await this.prisma.membership.findMany({
      where: { id: { in: seatedMembershipIds } },
    });
    const charges = await this.prisma.eventCharge.findMany({ where: { eventId } });
    const chargeByMembership = new Map(charges.map((c) => [c.membershipId, c]));

    const perMember = memberships.map((m) => {
      const charge = chargeByMembership.get(m.id);
      const amount = charge?.amount ?? event.costPerPerson ?? 0;
      return {
        membership_id: m.id,
        display_name: m.displayName,
        amount,
        currency: charge?.currency ?? event.currency ?? 'USD',
        paid: charge?.paid ?? false,
        paid_at: charge?.paidAt ?? null,
      };
    });

    const expected = perMember.reduce((sum, m) => sum + m.amount, 0);
    const collected = perMember.filter((m) => m.paid).reduce((sum, m) => sum + m.amount, 0);

    return {
      event_id: eventId,
      currency: event.currency ?? 'USD',
      expected_total: expected,
      collected_total: collected,
      outstanding_total: expected - collected,
      members: perMember,
    };
  }

  async markPaid(eventId: string, userId: string, membershipId: string, dto: MarkPaidDto) {
    const event = await this.requireEvent(eventId);
    await this.authz.requireOrganizer(event.groupId, userId);

    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, groupId: event.groupId },
    });
    if (!membership) throw new NotFoundException('Membership');

    return this.prisma.eventCharge.upsert({
      where: { eventId_membershipId: { eventId, membershipId } },
      update: { paid: dto.paid, paidAt: dto.paid ? new Date() : null, markedBy: userId },
      create: {
        eventId,
        membershipId,
        amount: event.costPerPerson ?? 0,
        currency: event.currency ?? 'USD',
        paid: dto.paid,
        paidAt: dto.paid ? new Date() : null,
        markedBy: userId,
      },
    });
  }

  private async requireEvent(eventId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt) throw new NotFoundException('Event');
    return event;
  }

  private async seatedGoingMembershipIds(eventId: string): Promise<string[]> {
    const [rsvps, waiting] = await Promise.all([
      this.prisma.rsvp.findMany({ where: { eventId, response: 'going' } }),
      this.prisma.waitlistEntry.findMany({ where: { eventId, state: 'waiting' } }),
    ]);
    const waitingIds = new Set(waiting.map((w) => w.membershipId));
    return rsvps.filter((r) => !waitingIds.has(r.membershipId)).map((r) => r.membershipId);
  }
}
