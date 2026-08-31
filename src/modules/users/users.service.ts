import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EntitlementService } from '../../common/entitlement/entitlement.service';
import { NotFoundException, ValidationException } from '../../common/errors/app.exception';
import { UpdateMeDto } from './dto/update-me.dto';

const UPLOADS_DIR = join(__dirname, '..', '..', '..', 'uploads', 'avatars');
const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlementService: EntitlementService,
    private readonly config: ConfigService,
  ) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User');

    const [groupCount, eventsGoingCount, answeredRsvps, isPro] = await Promise.all([
      this.prisma.group.count({ where: { ownerId: userId, deletedAt: null } }),
      this.prisma.rsvp.count({
        where: { membership: { userId }, response: 'going', event: { status: 'completed' } },
      }),
      this.prisma.rsvp.findMany({
        where: { membership: { userId }, attended: { not: null } },
        select: { attended: true },
      }),
      this.entitlementService.isPro(userId),
    ]);

    const attendedCount = answeredRsvps.filter((r) => r.attended).length;
    const showUpRate =
      answeredRsvps.length > 0 ? Math.round((attendedCount / answeredRsvps.length) * 100) : null;

    return {
      ...user,
      is_pro: isPro,
      counts: { owned_groups: groupCount, events_going: eventsGoingCount, show_up_rate: showUpRate },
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

  async uploadAvatar(userId: string, file?: Express.Multer.File) {
    if (!file) {
      throw new ValidationException('No file was uploaded.');
    }

    const extension = ALLOWED_MIME_TYPES[file.mimetype];
    if (!extension) {
      throw new ValidationException('Avatar must be a JPEG, PNG, or WebP image.');
    }
    if (file.size > MAX_AVATAR_BYTES) {
      throw new ValidationException('Avatar must be 5MB or smaller.');
    }

    await fs.mkdir(UPLOADS_DIR, { recursive: true });
    const filename = `${userId}-${randomUUID()}.${extension}`;
    await fs.writeFile(join(UPLOADS_DIR, filename), file.buffer);

    const avatarUrl = `${this.config.get<string>('apiBaseUrl')}/uploads/avatars/${filename}`;
    return this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl },
    });
  }

  async deleteMe(userId: string) {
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
