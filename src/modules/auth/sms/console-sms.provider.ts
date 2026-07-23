import { Injectable, Logger } from '@nestjs/common';
import { SmsProvider } from './sms-provider.interface';

/** Dev/local provider — logs the OTP instead of sending a real SMS. */
@Injectable()
export class ConsoleSmsProvider implements SmsProvider {
  private readonly logger = new Logger('ConsoleSmsProvider');

  async sendOtp(phoneE164: string, code: string): Promise<void> {
    this.logger.log(`[DEV OTP] ${phoneE164} -> ${code}`);
  }
}
