import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { GroupAuthzService } from '../../common/authz/group-authz.service';
import { EntitlementService } from '../../common/entitlement/entitlement.service';
import { RequiresProException } from '../../common/errors/app.exception';

@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: GroupAuthzService,
    private readonly entitlementService: EntitlementService,
  ) {}

  async getStats(groupId: string, userId: string, period: 'month' | 'all') {
    await this.authz.requireMembership(groupId, userId);
    const group = await this.authz.requireGroup(groupId);
    if (!(await this.entitlementService.isPro(group.ownerId))) {
      throw new RequiresProException('stats', 'Group stats are a Pro feature.');
    }

    const since = period === 'month' ? new Date(Date.now() - 30 * 86_400_000) : new Date(0);

    const completedEvents = await this.prisma.event.findMany({
      where: { groupId, status: 'completed', deletedAt: null, startsAt: { gte: since } },
    });
    const eventIds = completedEvents.map((e) => e.id);

    const memberships = await this.prisma.membership.findMany({
      where: { groupId, status: 'active' },
    });

    const attendance = await Promise.all(
      memberships.map(async (m) => {
        const going = await this.prisma.rsvp.count({
          where: { membershipId: m.id, eventId: { in: eventIds }, response: 'going' },
        });
        return {
          membership_id: m.id,
          display_name: m.displayName,
          games_attended: going,
          games_total: eventIds.length,
        };
      }),
    );

    const streaks = await this.computeStreaks(
      groupId,
      memberships.map((m) => m.id),
    );

    const mostReliable = [...attendance].sort((a, b) => b.games_attended - a.games_attended)[0];
    const mostFlaky = [...attendance]
      .filter((a) => a.games_total > 0)
      .sort((a, b) => a.games_attended / a.games_total - b.games_attended / b.games_total)[0];

    return {
      period,
      games_count: eventIds.length,
      leaderboard: attendance.sort((a, b) => b.games_attended - a.games_attended),
      streaks,
      badges: {
        most_reliable: mostReliable
          ? { membership_id: mostReliable.membership_id, display_name: mostReliable.display_name }
          : null,
        most_flaky: mostFlaky
          ? { membership_id: mostFlaky.membership_id, display_name: mostFlaky.display_name }
          : null,
      },
    };
  }

  async getShareable(groupId: string, userId: string) {
    const stats = await this.getStats(groupId, userId, 'month');
    const group = await this.authz.requireGroup(groupId);
    return {
      group_name: group.name,
      group_emoji: group.emoji,
      games_count: stats.games_count,
      top_attendee: stats.leaderboard[0] ?? null,
      badges: stats.badges,
    };
  }

  private async computeStreaks(groupId: string, membershipIds: string[]) {
    const events = await this.prisma.event.findMany({
      where: { groupId, status: 'completed', deletedAt: null },
      orderBy: { startsAt: 'desc' },
      take: 20,
    });

    const streaks: Record<string, number> = {};
    for (const membershipId of membershipIds) {
      let streak = 0;
      for (const event of events) {
        const rsvp = await this.prisma.rsvp.findUnique({
          where: { eventId_membershipId: { eventId: event.id, membershipId } },
        });
        if (rsvp?.response === 'going') streak += 1;
        else break;
      }
      streaks[membershipId] = streak;
    }
    return streaks;
  }
}
