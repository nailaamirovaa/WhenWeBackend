import { Injectable } from '@nestjs/common';
import { Membership } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ForbiddenException, NotFoundException } from '../errors/app.exception';

/** Row-level authorization shared by groups/events/rsvp/payments/stats/availability. */
@Injectable()
export class GroupAuthzService {
  constructor(private readonly prisma: PrismaService) {}

  async requireMembership(groupId: string, userId: string): Promise<Membership> {
    const membership = await this.prisma.membership.findFirst({
      where: { groupId, userId, status: 'active' },
    });
    if (!membership) {
      throw new ForbiddenException('You are not a member of this group.');
    }
    return membership;
  }

  async requireOrganizer(groupId: string, userId: string): Promise<Membership> {
    const membership = await this.requireMembership(groupId, userId);
    if (membership.role !== 'organizer' && membership.role !== 'co_organizer') {
      throw new ForbiddenException('Only the organizer or co-organizer can do this.');
    }
    return membership;
  }

  async requireGroup(groupId: string) {
    const group = await this.prisma.group.findUnique({ where: { id: groupId } });
    if (!group || group.deletedAt) {
      throw new NotFoundException('Group');
    }
    return group;
  }
}
