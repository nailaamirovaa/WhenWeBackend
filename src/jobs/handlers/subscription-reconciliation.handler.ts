import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EntitlementService } from '../../common/entitlement/entitlement.service';
import { AppStoreServerApiService } from '../../modules/billing/appstore/app-store-server-api.service';
import { JwsVerifierService } from '../../modules/billing/appstore/jws-verifier.service';

/** Polls Apple for at-risk subscriptions and keeps local status/entitlement caches authoritative (§7). */
@Injectable()
export class SubscriptionReconciliationHandler {
  private readonly logger = new Logger('SubscriptionReconciliationHandler');

  constructor(
    private readonly prisma: PrismaService,
    private readonly appStoreApi: AppStoreServerApiService,
    private readonly jwsVerifier: JwsVerifierService,
    private readonly entitlementService: EntitlementService,
  ) {}

  async run(): Promise<void> {
    const atRisk = await this.prisma.subscription.findMany({
      where: {
        status: { in: ['trial', 'active', 'grace'] },
        expiresAt: { lte: new Date(Date.now() + 3 * 86_400_000) },
      },
    });

    for (const sub of atRisk) {
      try {
        await this.reconcileOne(sub);
      } catch (err) {
        this.logger.warn(
          `Reconciliation failed for ${sub.originalTransactionId}: ${(err as Error).message}`,
        );
      }
    }
  }

  private async reconcileOne(sub: { id: string; userId: string; originalTransactionId: string }) {
    const response = await this.appStoreApi.getSubscriptionStatuses(sub.originalTransactionId);
    const lastTransaction = response?.data?.[0]?.lastTransactions?.[0];
    if (!lastTransaction?.signedTransactionInfo) return;

    const transaction = await this.jwsVerifier.verify<{
      expiresDate?: number;
      revocationDate?: number;
    }>(lastTransaction.signedTransactionInfo);

    const status = transaction.revocationDate
      ? 'revoked'
      : transaction.expiresDate && transaction.expiresDate > Date.now()
        ? 'active'
        : 'expired';

    await this.prisma.subscription.update({
      where: { id: sub.id },
      data: {
        status,
        expiresAt: transaction.expiresDate ? new Date(transaction.expiresDate) : undefined,
      },
    });
    await this.entitlementService.refreshUserProCache(sub.userId);
  }
}
