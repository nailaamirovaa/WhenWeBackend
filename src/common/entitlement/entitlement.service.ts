import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Single source of truth for premium gating (§9 of the spec).
 *
 * `User.isPro` is a plain boolean for now — billing/payments are being
 * rebuilt separately, so there's currently no way to set it to true via the
 * API. The gate (and `paywall_trigger` responses) stay in place so Recurring
 * and Stats are ready to wire up to real entitlements once that lands.
 */
@Injectable()
export class EntitlementService {
  constructor(private readonly prisma: PrismaService) {}

  async isPro(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    return user?.isPro ?? false;
  }

  async activeGroupCount(userId: string): Promise<number> {
    return this.prisma.group.count({
      where: { ownerId: userId, archivedAt: null, deletedAt: null },
    });
  }
}
