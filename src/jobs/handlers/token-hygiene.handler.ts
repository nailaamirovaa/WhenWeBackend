import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

const STALE_DEVICE_DAYS = 60;
const OLD_OTP_DAYS = 30;
const EXPIRED_REFRESH_GRACE_DAYS = 7;

/** Prunes stale APNs tokens, old OTP rows, and long-expired refresh tokens (§7). */
@Injectable()
export class TokenHygieneHandler {
  private readonly logger = new Logger('TokenHygieneHandler');

  constructor(private readonly prisma: PrismaService) {}

  async run(): Promise<void> {
    const staleDeviceCutoff = new Date(Date.now() - STALE_DEVICE_DAYS * 86_400_000);
    const { count: deactivated } = await this.prisma.pushDevice.updateMany({
      where: { active: true, lastSeenAt: { lt: staleDeviceCutoff } },
      data: { active: false },
    });

    const oldOtpCutoff = new Date(Date.now() - OLD_OTP_DAYS * 86_400_000);
    const { count: deletedOtps } = await this.prisma.phoneVerification.deleteMany({
      where: { createdAt: { lt: oldOtpCutoff } },
    });

    const expiredRefreshCutoff = new Date(Date.now() - EXPIRED_REFRESH_GRACE_DAYS * 86_400_000);
    const { count: deletedRefresh } = await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: expiredRefreshCutoff } },
    });

    this.logger.log(
      `Token hygiene: deactivated ${deactivated} devices, deleted ${deletedOtps} old OTPs, ${deletedRefresh} old refresh tokens.`,
    );
  }
}
