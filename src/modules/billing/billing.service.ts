import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PrismaService } from '../../common/prisma/prisma.service';
import { REDIS_CLIENT } from '../../common/redis/redis.module';
import { EntitlementService } from '../../common/entitlement/entitlement.service';
import { NotFoundException, ValidationException } from '../../common/errors/app.exception';
import { JwsVerifierService } from './appstore/jws-verifier.service';

interface AppleTransactionPayload {
  transactionId: string;
  originalTransactionId: string;
  productId: string;
  purchaseDate: number;
  expiresDate?: number;
  type: string;
  environment: 'Sandbox' | 'Production';
  revocationDate?: number;
  appAccountToken?: string;
}

interface AppleRenewalPayload {
  autoRenewStatus?: number;
  autoRenewProductId?: string;
  originalTransactionId: string;
}

interface AppleNotificationPayload {
  notificationType: string;
  subtype?: string;
  notificationUUID: string;
  data: {
    signedTransactionInfo?: string;
    signedRenewalInfo?: string;
    environment: 'Sandbox' | 'Production';
  };
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger('BillingService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly entitlementService: EntitlementService,
    private readonly jwsVerifier: JwsVerifierService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async verifyTransaction(userId: string, signedTransaction: string) {
    const payload = await this.jwsVerifier.verify<AppleTransactionPayload>(signedTransaction);

    if (payload.revocationDate) {
      throw new ValidationException('This transaction has been revoked by Apple.');
    }

    const products = this.config.get('appStore.products') as {
      proAnnual: string;
      proMonthly: string;
      eventPass: string;
    };
    const environment = payload.environment === 'Production' ? 'production' : 'sandbox';

    if (payload.productId === products.proAnnual || payload.productId === products.proMonthly) {
      await this.prisma.subscription.upsert({
        where: { originalTransactionId: payload.originalTransactionId },
        update: {
          userId,
          productId: payload.productId,
          status: 'active',
          expiresAt: new Date(payload.expiresDate ?? Date.now()),
          environment,
          latestTransactionId: payload.transactionId,
          rawPayload: payload as any,
        },
        create: {
          userId,
          originalTransactionId: payload.originalTransactionId,
          productId: payload.productId,
          status: 'active',
          expiresAt: new Date(payload.expiresDate ?? Date.now()),
          environment,
          latestTransactionId: payload.transactionId,
          rawPayload: payload as any,
        },
      });
      await this.entitlementService.refreshUserProCache(userId);
    } else if (payload.productId === products.eventPass) {
      await this.prisma.eventPass.upsert({
        where: { transactionId: payload.transactionId },
        update: {},
        create: { userId, transactionId: payload.transactionId },
      });
    } else {
      throw new ValidationException(`Unrecognized product id: ${payload.productId}`);
    }

    return this.getEntitlements(userId);
  }

  async getEntitlements(userId: string) {
    const [isPro, subscription, eventPasses] = await Promise.all([
      this.entitlementService.isPro(userId),
      this.prisma.subscription.findFirst({ where: { userId }, orderBy: { expiresAt: 'desc' } }),
      this.prisma.eventPass.findMany({
        where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      }),
    ]);

    return { is_pro: isPro, subscription, active_event_passes: eventPasses };
  }

  async redeemEventPass(userId: string, transactionId: string, eventId: string) {
    const pass = await this.prisma.eventPass.findUnique({ where: { transactionId } });
    if (!pass || pass.userId !== userId) throw new NotFoundException('Event pass');
    if (pass.redeemedAt && pass.eventId !== eventId) {
      throw new ValidationException('This pass has already been redeemed for a different event.');
    }

    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event');

    const expiresAt = new Date(event.startsAt.getTime() + (event.durationMin + 24 * 60) * 60_000);

    return this.prisma.eventPass.update({
      where: { transactionId },
      data: { eventId, redeemedAt: pass.redeemedAt ?? new Date(), expiresAt },
    });
  }

  async handleAppleWebhook(signedPayload: string): Promise<void> {
    const notification = await this.jwsVerifier.verify<AppleNotificationPayload>(signedPayload);

    const seen = await this.redis.set(
      `appstore:webhook:${notification.notificationUUID}`,
      '1',
      'EX',
      60 * 60 * 24,
      'NX',
    );
    if (seen === null) {
      this.logger.log(
        `Duplicate App Store notification ${notification.notificationUUID}, skipping.`,
      );
      return;
    }

    if (!notification.data.signedTransactionInfo) return;
    const transaction = await this.jwsVerifier.verify<AppleTransactionPayload>(
      notification.data.signedTransactionInfo,
    );
    const renewal = notification.data.signedRenewalInfo
      ? await this.jwsVerifier.verify<AppleRenewalPayload>(notification.data.signedRenewalInfo)
      : undefined;

    const existing = await this.prisma.subscription.findUnique({
      where: { originalTransactionId: transaction.originalTransactionId },
    });
    if (!existing) {
      this.logger.warn(
        `Webhook for unknown originalTransactionId=${transaction.originalTransactionId} (notification=${notification.notificationType}) — no local Subscription to attribute yet.`,
      );
      return;
    }

    const status = this.resolveStatus(notification.notificationType, notification.subtype);

    await this.prisma.subscription.update({
      where: { id: existing.id },
      data: {
        status: status ?? existing.status,
        expiresAt: transaction.expiresDate ? new Date(transaction.expiresDate) : existing.expiresAt,
        autoRenew:
          renewal?.autoRenewStatus !== undefined
            ? renewal.autoRenewStatus === 1
            : existing.autoRenew,
        latestTransactionId: transaction.transactionId,
        rawPayload: transaction as any,
      },
    });

    await this.entitlementService.refreshUserProCache(existing.userId);
  }

  private resolveStatus(
    notificationType: string,
    subtype?: string,
  ): 'trial' | 'active' | 'grace' | 'expired' | 'revoked' | undefined {
    switch (notificationType) {
      case 'SUBSCRIBED':
        return subtype === 'INITIAL_BUY' ? 'trial' : 'active';
      case 'DID_RENEW':
        return 'active';
      case 'DID_FAIL_TO_RENEW':
        return subtype === 'GRACE_PERIOD' ? 'grace' : 'expired';
      case 'GRACE_PERIOD_EXPIRED':
      case 'EXPIRED':
        return 'expired';
      case 'REFUND':
      case 'REVOKE':
        return 'revoked';
      default:
        return undefined;
    }
  }
}
