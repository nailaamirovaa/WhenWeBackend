import { Injectable } from '@nestjs/common';
import { AvailabilitySlot } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { GroupAuthzService } from '../../common/authz/group-authz.service';
import { UpdateAvailabilityDto } from './dto/update-availability.dto';

const SLOTS: AvailabilitySlot[] = ['am', 'pm', 'eve'];

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: GroupAuthzService,
  ) {}

  async getMine(userId: string) {
    const rows = await this.prisma.availability.findMany({ where: { userId } });
    const byKey = new Map(rows.map((r) => [`${r.weekday}:${r.slot}`, r]));

    const grid = [];
    for (let weekday = 0; weekday < 7; weekday++) {
      for (const slot of SLOTS) {
        const existing = byKey.get(`${weekday}:${slot}`);
        grid.push({ weekday, slot, state: existing?.state ?? 'free' });
      }
    }
    return grid;
  }

  async updateMine(userId: string, dto: UpdateAvailabilityDto) {
    await this.prisma.$transaction(
      dto.entries.map((entry) =>
        this.prisma.availability.upsert({
          where: { userId_weekday_slot: { userId, weekday: entry.weekday, slot: entry.slot } },
          update: { state: entry.state },
          create: { userId, weekday: entry.weekday, slot: entry.slot, state: entry.state },
        }),
      ),
    );
    return this.getMine(userId);
  }

  async getGroupOverlap(groupId: string, userId: string) {
    await this.authz.requireMembership(groupId, userId);

    const memberships = await this.prisma.membership.findMany({
      where: { groupId, status: 'active', userId: { not: null } },
    });
    const userIds = memberships.map((m) => m.userId!).filter(Boolean);

    const availability = await this.prisma.availability.findMany({
      where: { userId: { in: userIds } },
      include: { user: true },
    });

    const byKey = new Map<string, { free: string[]; maybe: string[] }>();
    for (let weekday = 0; weekday < 7; weekday++) {
      for (const slot of SLOTS) {
        byKey.set(`${weekday}:${slot}`, { free: [], maybe: [] });
      }
    }

    for (const entry of availability) {
      const bucket = byKey.get(`${entry.weekday}:${entry.slot}`);
      if (!bucket) continue;
      if (entry.state === 'free') bucket.free.push(entry.user.fullName ?? 'Member');
      if (entry.state === 'maybe') bucket.maybe.push(entry.user.fullName ?? 'Member');
    }

    const heatmap = [];
    for (const [key, bucket] of byKey) {
      const [weekday, slot] = key.split(':');
      heatmap.push({
        weekday: Number(weekday),
        slot,
        free_count: bucket.free.length,
        maybe_count: bucket.maybe.length,
        free_members: bucket.free,
        maybe_members: bucket.maybe,
      });
    }
    return heatmap;
  }
}
