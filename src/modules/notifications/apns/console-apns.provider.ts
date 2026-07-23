import { Injectable, Logger } from '@nestjs/common';
import { ApnsNotification, ApnsProvider } from './apns-provider.interface';

/** Dev/local provider — logs the push instead of hitting APNs. */
@Injectable()
export class ConsoleApnsProvider implements ApnsProvider {
  private readonly logger = new Logger('ConsoleApnsProvider');

  async send(
    deviceToken: string,
    environment: 'sandbox' | 'production',
    notification: ApnsNotification,
  ): Promise<void> {
    this.logger.log(
      `[DEV PUSH -> ${environment}] token=${deviceToken.slice(0, 8)}… ${notification.category}: "${notification.title}" — ${notification.body} (${notification.deepLink})`,
    );
  }
}
