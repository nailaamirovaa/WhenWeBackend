import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EntitlementService } from '../../common/entitlement/entitlement.service';
import { NotFoundException } from '../../common/errors/app.exception';
import { UpdateMeDto } from './dto/update-me.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlementService: EntitlementService,
  ) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User');

    const [groupCount, eventsGoingCount, isPro] = await Promise.all([
      this.prisma.group.count({ where: { ownerId: userId, deletedAt: null } }),
      this.prisma.rsvp.count({
        where: { membership: { userId }, response: 'going' },
      }),
      this.entitlementService.isPro(userId),
    ]);

    return {
      ...user,
      is_pro: isPro,
      counts: { owned_groups: groupCount, events_going: eventsGoingCount },
    };
  }

  async updateMe(userId: string, dto: UpdateMeDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        fullName: dto.full_name,
        avatarUrl: dto.avatar_url,
        locale: dto.locale,
        timeZone: dto.time_zone,
      },
    });
  }

  async deleteMe(userId: string) {
    // GDPR-style deletion: anonymize PII, keep rows needed for group history integrity.
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        appleUserId: null,
        googleUserId: null,
        fullName: 'Deleted user',
        avatarUrl: null,
        email: null,
        deletedAt: new Date(),
      },
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.prisma.pushDevice.updateMany({ where: { userId }, data: { active: false } });
  }
}
