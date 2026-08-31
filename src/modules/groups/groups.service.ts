import { Injectable } from '@nestjs/common';
import { nanoid } from 'nanoid';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EntitlementService } from '../../common/entitlement/entitlement.service';
import { GroupAuthzService } from '../../common/authz/group-authz.service';
import { MemberTokenService } from '../../common/tokens/member-token.service';
import {
  ConflictException,
  NotFoundException,
  RequiresProException,
} from '../../common/errors/app.exception';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { EventsService } from '../events/events.service';

@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlementService: EntitlementService,
    private readonly authz: GroupAuthzService,
    private readonly memberTokenService: MemberTokenService,
    private readonly eventsService: EventsService,
  ) {}

  async create(userId: string, dto: CreateGroupDto) {
    const isPro = await this.entitlementService.isPro(userId);
    if (!isPro) {
      const activeGroups = await this.entitlementService.activeGroupCount(userId);
      if (activeGroups >= 1) {
        throw new RequiresProException(
          'second_group',
          'Free accounts can organize one active group.',
        );
      }
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    return this.prisma.group.create({
      data: {
        name: dto.name,
        activityType: dto.activity_type,
        activityLabel: dto.activity_label,
        emoji: dto.emoji ?? '🎯',
        ownerId: userId,
        defaultTimeZone: user?.timeZone ?? 'UTC',
        inviteCode: nanoid(10),
        memberships: {
          create: {
            userId,
            displayName: user?.fullName ?? 'Organizer',
            role: 'organizer',
            joinedVia: 'app',
          },
        },
      },
      include: { memberships: true },
    });
  }

  async listForUser(userId: string) {
    const groups = await this.prisma.group.findMany({
      where: {
        deletedAt: null,
        memberships: { some: { userId, status: 'active' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(
      groups.map(async (group) => {
        const [memberCount, nextEvent] = await Promise.all([
          this.prisma.membership.count({
            where: { groupId: group.id, status: 'active' },
          }),
          this.prisma.event.findFirst({
            where: {
              groupId: group.id,
              deletedAt: null,
              status: { in: ['open', 'confirmed'] },
              startsAt: { gte: new Date() },
            },
            orderBy: { startsAt: 'asc' },
          }),
        ]);

        return {
          ...group,
          member_count: memberCount,
          next_event: nextEvent
            ? { ...nextEvent, counts: await this.eventsService.computeCounts(nextEvent.id) }
            : null,
        };
      }),
    );
  }

  async getDetail(groupId: string, userId: string) {
    await this.authz.requireMembership(groupId, userId);
    const group = await this.authz.requireGroup(groupId);

    const [members, upcomingEvents] = await Promise.all([
      this.prisma.membership.findMany({
        where: { groupId, status: 'active' },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.event.findMany({
        where: {
          groupId,
          deletedAt: null,
          status: { in: ['open', 'confirmed'] },
          startsAt: { gte: new Date() },
        },
        orderBy: { startsAt: 'asc' },
        take: 10,
      }),
    ]);

    return { ...group, members, upcoming_events: upcomingEvents };
  }

  async update(groupId: string, userId: string, dto: UpdateGroupDto) {
    await this.authz.requireOrganizer(groupId, userId);
    return this.prisma.group.update({
      where: { id: groupId },
      data: {
        name: dto.name,
        emoji: dto.emoji,
        photoUrl: dto.photo_url,
        archivedAt: dto.archived === undefined ? undefined : dto.archived ? new Date() : null,
      },
    });
  }

  async rotateInviteLink(groupId: string, userId: string) {
    await this.authz.requireOrganizer(groupId, userId);
    const group = await this.prisma.group.update({
      where: { id: groupId },
      data: { inviteCode: nanoid(10) },
    });
    return {
      invite_code: group.inviteCode,
      invite_url: `whenwe://join/${group.inviteCode}`,
    };
  }

  async getJoinPreview(inviteCode: string) {
    const group = await this.prisma.group.findUnique({
      where: { inviteCode },
      include: { _count: { select: { memberships: { where: { status: 'active' } } } } },
    });
    if (!group || group.deletedAt || group.archivedAt) {
      throw new NotFoundException('Group invite');
    }
    return {
      id: group.id,
      name: group.name,
      emoji: group.emoji,
      activity_type: group.activityType,
      member_count: group._count.memberships,
    };
  }

  async joinByInviteCode(inviteCode: string, userId: string) {
    const group = await this.prisma.group.findUnique({
      where: { inviteCode },
    });
    if (!group || group.deletedAt || group.archivedAt) {
      throw new NotFoundException('Group invite');
    }

    const existing = await this.prisma.membership.findFirst({
      where: { groupId: group.id, userId },
    });
    if (existing) {
      if (existing.status === 'removed') {
        throw new ConflictException(
          'membership_removed',
          'You were removed from this group. Ask an organizer to add you back.',
        );
      }
      return existing;
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User');
    }

    return this.prisma.membership.create({
      data: {
        groupId: group.id,
        userId,
        displayName: user.fullName ?? 'Member',
        avatarUrl: user.avatarUrl,
        role: 'member',
        status: 'active',
        joinedVia: 'link',
      },
    });
  }

  async addMember(groupId: string, userId: string, dto: AddMemberDto) {
    await this.authz.requireOrganizer(groupId, userId);
    return this.prisma.membership.create({
      data: {
        groupId,
        displayName: dto.display_name,
        avatarUrl: dto.avatar_url,
        role: 'member',
        joinedVia: 'app',
      },
    });
  }

  async removeMember(groupId: string, userId: string, membershipId: string) {
    await this.authz.requireOrganizer(groupId, userId);
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, groupId },
    });
    if (!membership) throw new NotFoundException('Membership');
    await this.prisma.membership.update({
      where: { id: membershipId },
      data: { status: 'removed' },
    });
  }

  async claimMembership(userId: string, memberToken: string) {
    const payload = this.memberTokenService.verify(memberToken);
    const membership = await this.prisma.membership.findUnique({
      where: { id: payload.membership_id },
    });
    if (!membership) {
      throw new NotFoundException('Membership');
    }
    if (membership.userId) {
      throw new ConflictException(
        'already_claimed',
        'This membership already belongs to an account.',
      );
    }

    const existingForUser = await this.prisma.membership.findFirst({
      where: { groupId: membership.groupId, userId, status: 'active' },
    });
    if (existingForUser) {
      throw new ConflictException(
        'already_member',
        'You are already a member of this group under a different membership.',
      );
    }

    return this.prisma.membership.update({
      where: { id: membership.id },
      data: { userId, joinedVia: 'app' },
    });
  }
}
