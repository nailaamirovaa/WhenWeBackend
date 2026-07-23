import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Single source of truth for premium gating (§9 of the spec).
 * - isPro: user has an active/trialing subscription.
 * - eventUnlocked: the group owner is Pro OR a valid EventPass is bound to the event.
 */
@Injectable()
export class EntitlementService {
  constructor(private readonly prisma: PrismaService) {}

  async isPro(userId: string): Promise<boolean> {
    const activeSub = await this.prisma.subscription.findFirst({
      where: {
        userId,
        status: { in: ['trial', 'active', 'grace'] },
        expiresAt: { gt: new Date() },
      },
    });
    return !!activeSub;
  }

  async eventUnlocked(eventId: string): Promise<boolean> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: { group: true },
    });
    if (!event) return false;

    const ownerIsPro = await this.isPro(event.group.ownerId);
    if (ownerIsPro) return true;

    const validPass = await this.prisma.eventPass.findFirst({
      where: {
        eventId,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });
    return !!validPass;
  }

  async activeGroupCount(userId: string): Promise<number> {
    return this.prisma.group.count({
      where: { ownerId: userId, archivedAt: null, deletedAt: null },
    });
  }

  /** Refresh the denormalized User.isPro cache used for quick client reads. */
  async refreshUserProCache(userId: string): Promise<void> {
    const isPro = await this.isPro(userId);
    await this.prisma.user.update({ where: { id: userId }, data: { isPro } });
  }
}
